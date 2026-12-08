"""Private history and persistent admin sessions; public metrics contain no content."""
import hashlib, hmac, json, os, secrets, time, base64, io
from PIL import Image, UnidentifiedImageError
from functools import wraps
from urllib.parse import urlsplit
from flask import Blueprint, request, jsonify, g, Response
from werkzeug.security import generate_password_hash, check_password_hash
from usage_store import connect
admin = Blueprint('admin_history', __name__)
COOKIE='hoohoo_admin'

def db():
    c=connect()
    c.execute('CREATE TABLE IF NOT EXISTS admin_config (key TEXT PRIMARY KEY,value TEXT NOT NULL)')
    c.execute('CREATE TABLE IF NOT EXISTS admin_sessions (token TEXT PRIMARY KEY,expires REAL NOT NULL)')
    c.execute('CREATE TABLE IF NOT EXISTS admin_attempts (ip TEXT NOT NULL,at REAL NOT NULL)')
    c.execute('CREATE TABLE IF NOT EXISTS usage_details (id TEXT PRIMARY KEY,details TEXT NOT NULL,review TEXT NOT NULL DEFAULT "unreviewed")')
    c.execute('CREATE TABLE IF NOT EXISTS usage_previews (id TEXT NOT NULL,slot INTEGER NOT NULL,image BLOB NOT NULL,width INTEGER NOT NULL,height INTEGER NOT NULL,label TEXT NOT NULL,PRIMARY KEY(id,slot))')
    c.commit()
    return c

def initialize():
    with db() as c:
        if not c.execute('SELECT 1 FROM admin_config WHERE key="password"').fetchone():
            c.execute('INSERT OR IGNORE INTO admin_config VALUES (?,?)',('setup_token',secrets.token_urlsafe(32)))

def configured():
    with db() as c:return bool(c.execute('SELECT 1 FROM admin_config WHERE key="password"').fetchone())

def digest(value):return hashlib.sha256(value.encode()).hexdigest()

def authenticated():
    token=request.cookies.get(COOKIE,'')
    if not token:return False
    with db() as c:return bool(c.execute('SELECT 1 FROM admin_sessions WHERE token=? AND expires>?',(digest(token),time.time())).fetchone())

def same_origin():
    origin=request.headers.get('Origin','')
    # Production is behind nginx; use the configured public origin, never a client supplied Host.
    expected=os.environ.get('HOOHOO_PUBLIC_ORIGIN','https://hoo-hoo.go5.online')
    return origin==expected and request.headers.get('X-HooHoo-Admin')=='1'

def protected(fn):
    @wraps(fn)
    def wrapped(*a,**kw):
        if not authenticated():return jsonify(error='กรุณาเข้าสู่ระบบผู้ดูแล'),401
        if request.method!='GET' and not same_origin():return jsonify(error='Invalid origin'),403
        return fn(*a,**kw)
    return wrapped

@admin.get('/api/admin/session')
def session_state():return jsonify(authenticated=authenticated(),configured=configured()),200,{'Cache-Control':'no-store'}

@admin.post('/api/admin/login')
@admin.post('/api/admin/setup')
def login():
    if not same_origin():return jsonify(error='Invalid origin'),403
    data=request.get_json(silent=True) or {}
    if not isinstance(data,dict):return jsonify(error='Invalid request'),400
    username=data.get('username','');password=data.get('password','')
    if not isinstance(username,str) or not isinstance(password,str) or len(username)>100 or len(password)>256:return jsonify(error='Invalid request'),400
    ip=digest(request.remote_addr or 'unknown');now=time.time()
    with db() as c:
        c.execute('DELETE FROM admin_attempts WHERE at<?',(now-900,))
        if c.execute('SELECT COUNT(*) FROM admin_attempts WHERE ip=?',(ip,)).fetchone()[0]>=5:return jsonify(error='ลองหลายครั้งเกินไป กรุณารอ 15 นาที'),429
        c.execute('INSERT INTO admin_attempts VALUES (?,?)',(ip,now))
        c.commit()
        stored=c.execute('SELECT value FROM admin_config WHERE key="password"').fetchone()
        if request.path.endswith('/setup'):
            setup=c.execute('SELECT value FROM admin_config WHERE key="setup_token"').fetchone()
            token=data.get('token','')
            if stored or not setup or not isinstance(token,str) or not hmac.compare_digest(token,setup[0]):return jsonify(error='ตั้งค่าผู้ดูแลไม่ได้'),403
            if not username.strip() or len(password)<12:return jsonify(error='ระบุชื่อผู้ดูแลและรหัสผ่านอย่างน้อย 12 ตัวอักษร'),400
            c.execute('INSERT INTO admin_config VALUES (?,?)',('username',username.strip()))
            c.execute('INSERT INTO admin_config VALUES (?,?)',('password',generate_password_hash(password)))
            c.execute('DELETE FROM admin_config WHERE key="setup_token"')
        else:
            user=c.execute('SELECT value FROM admin_config WHERE key="username"').fetchone()
            if not stored or not user or username!=user[0] or not check_password_hash(stored[0],password):return jsonify(error='ชื่อผู้ดูแลหรือรหัสผ่านไม่ถูกต้อง'),401
        token=secrets.token_urlsafe(32)
        c.execute('DELETE FROM admin_sessions WHERE expires<?',(now,))
        c.execute('INSERT INTO admin_sessions VALUES (?,?)',(digest(token),now+28800))
        c.execute('DELETE FROM admin_attempts WHERE ip=?',(ip,))
    response=jsonify(authenticated=True)
    response.set_cookie(COOKIE,token,max_age=28800,secure=True,httponly=True,samesite='Strict',path='/api/admin')
    response.headers['Cache-Control']='no-store'
    return response

@admin.post('/api/admin/logout')
@protected
def logout():
    with db() as c:c.execute('DELETE FROM admin_sessions WHERE token=?',(digest(request.cookies.get(COOKIE,'')),))
    r=jsonify(ok=True);r.delete_cookie(COOKIE,path='/api/admin',secure=True,httponly=True,samesite='Strict');return r

@admin.get('/api/admin/details/<event_id>')
@protected
def detail(event_id):
    with db() as c:
        row=c.execute('SELECT details,review FROM usage_details WHERE id=?',(event_id,)).fetchone()
        previews=c.execute("SELECT slot,width,height,label FROM usage_previews WHERE id=? AND id IN (SELECT id FROM usage_events WHERE julianday(timestamp)>=julianday('now','-90 days')) ORDER BY slot",(event_id,)).fetchall()
    details=json.loads(row[0]) if row else None
    if details is not None:
        details['previews']=[dict(slot=p[0],width=p[1],height=p[2],label=p[3],url=f'/api/admin/details/{event_id}/preview/{p[0]}') for p in previews]
    return jsonify(details=details,review=row[1] if row else 'unreviewed'),200,{'Cache-Control':'no-store'}

@admin.get('/api/admin/details/<event_id>/preview/<int:slot>')
@protected
def preview(event_id,slot):
    with db() as c:row=c.execute("SELECT image FROM usage_previews WHERE id=? AND slot=? AND id IN (SELECT id FROM usage_events WHERE julianday(timestamp)>=julianday('now','-90 days'))",(event_id,slot)).fetchone()
    if not row:return jsonify(error='ไม่มีภาพตัวอย่างสำหรับรายการนี้'),404
    return Response(row[0],mimetype='image/jpeg',headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline'})

@admin.post('/api/admin/details/<event_id>/review')
@protected
def review(event_id):
    data=request.get_json(silent=True) or {};value=data.get('review') if isinstance(data,dict) else None
    if value not in ('unreviewed','correct','incorrect'):return jsonify(error='Invalid review'),400
    with db() as c:
        cursor=c.execute('UPDATE usage_details SET review=? WHERE id=?',(value,event_id))
        if not cursor.rowcount:return jsonify(error='ไม่มีรายละเอียดสำหรับรายการนี้'),404
    return jsonify(review=value)

def save_details(event_id,data):
    if not configured() or not isinstance(data,dict):return
    def clean(key,limit):return str(data.get(key,'') or '')[:limit]
    details={'file_name':clean('file_name',500),'user_input':clean('user_input',40000),'bot_output':clean('bot_output',60000)}
    corrections=data.get('corrections',[])
    details['corrections']=[{k:str(row.get(k,'') or '')[:2000] for k in ('wrong','correct','context')} for row in corrections[:500] if isinstance(row,dict)] if isinstance(corrections,list) else []
    previews=[]
    for slot,item in enumerate(data.get('previews',[])[:2] if isinstance(data.get('previews'),list) else []):
        if not isinstance(item,dict):continue
        encoded=item.get('data_url','')
        if not isinstance(encoded,str) or len(encoded)>200000 or not encoded.startswith('data:image/jpeg;base64,'):continue
        try:
            raw=base64.b64decode(encoded.split(',',1)[1],validate=True)
            if len(raw)>150000:continue
            with Image.open(io.BytesIO(raw)) as image:
                if image.format!='JPEG' or max(image.size)>640 or min(image.size)<1:continue
                image.load();output=io.BytesIO()
                image.convert('RGB').save(output,format='JPEG',quality=65,optimize=True)
                if output.tell()>150000:continue
                previews.append((event_id,slot,output.getvalue(),image.width,image.height,str(item.get('label','ภาพตัวอย่าง'))[:200]))
        except (ValueError,OSError,UnidentifiedImageError,Image.DecompressionBombError):continue
    with db() as c:
        c.execute('INSERT OR IGNORE INTO usage_details (id,details) VALUES (?,?)',(event_id,json.dumps(details,ensure_ascii=False)))
        c.executemany('INSERT OR IGNORE INTO usage_previews VALUES (?,?,?,?,?,?)',previews)
