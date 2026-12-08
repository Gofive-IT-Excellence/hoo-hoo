"""Durable, content-free usage records. No document text, filenames or chat messages."""
import os, sqlite3, uuid
from datetime import datetime, timezone
from flask import Blueprint, request, jsonify
usage = Blueprint('usage', __name__)
MODES = {'single':'ตรวจคำผิดจากภาพ','compare':'เปรียบเทียบ 2 ไฟล์','text-proofreader':'ตรวจคำผิดจากเอกสาร','chat':'HOO HOO Chat'}
def connect():
    path=os.environ.get('HOOHOO_USAGE_DB','/app/data/usage.sqlite')
    os.makedirs(os.path.dirname(os.path.abspath(path)),exist_ok=True)
    c=sqlite3.connect(path,timeout=10)
    c.execute('PRAGMA journal_mode=WAL')
    c.execute('CREATE TABLE IF NOT EXISTS usage_events (id TEXT PRIMARY KEY,timestamp TEXT NOT NULL,mode TEXT NOT NULL,status TEXT NOT NULL,duration_ms INTEGER NOT NULL,wrong_count INTEGER,outcome TEXT NOT NULL)')
    return c
@usage.post('/api/usage')
def record():
    data=request.get_json(silent=True)
    try:
        if not isinstance(data,dict):raise ValueError()
        event_id=str(uuid.UUID(data['id']))
        mode=data['mode'];status=data['status'];outcome=data.get('outcome','complete')
        duration=data['duration_ms'];count=data.get('wrong_count')
        if mode not in MODES or status not in ('SUCCESS','ERROR') or outcome not in ('complete','partial','failed','cancelled'):raise ValueError()
        if type(duration) is not int or not 0<=duration<=86400000:raise ValueError()
        if count is not None and (type(count) is not int or not 0<=count<=1000000):raise ValueError()
    except (ValueError,KeyError,TypeError,AttributeError):return jsonify(error='Invalid usage record'),400
    try:
        with connect() as c:
            c.execute('INSERT OR IGNORE INTO usage_events VALUES (?,?,?,?,?,?,?)',(event_id,datetime.now(timezone.utc).isoformat(),mode,status,duration,count,outcome))
        from admin_history import save_details
        save_details(event_id,data.get("details"))
        return jsonify(saved=True,id=event_id),200
    except (sqlite3.Error,OSError):return jsonify(error='Usage storage unavailable'),503
@usage.get('/api/logs')
def logs():
    try:
        with connect() as c:rows=c.execute('SELECT id,timestamp,mode,status,duration_ms,wrong_count,outcome FROM usage_events ORDER BY timestamp DESC LIMIT 5000').fetchall()
        return jsonify(logs=[dict(id=r[0],timestamp=r[1],flow_name=MODES[r[2]],status=r[3],duration_ms=r[4],wrong_count=r[5],metadata={'mode':r[2],'outcome':r[6],'source':'live-usage','count_recorded':r[5] is not None},file_name='',user_input='',bot_output='',model='',system_type='CHAT' if r[2]=='chat' else 'OCR') for r in rows])
    except (sqlite3.Error,OSError):return jsonify(error='Usage storage unavailable'),503
