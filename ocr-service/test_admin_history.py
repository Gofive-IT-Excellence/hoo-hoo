import os, tempfile, unittest, uuid, base64, io
from PIL import Image
from flask import Flask
from usage_store import usage
from admin_history import admin, initialize, db
H={'Origin':'https://hoo-hoo.go5.online','X-HooHoo-Admin':'1'}
class AdminTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.old=os.environ.get('HOOHOO_USAGE_DB');os.environ['HOOHOO_USAGE_DB']=self.tmp.name+'/usage.sqlite'
  self.app=Flask(__name__);self.app.register_blueprint(usage);self.app.register_blueprint(admin);initialize();self.c=self.app.test_client();self.anon=self.app.test_client()
  with db() as c:self.token=c.execute('SELECT value FROM admin_config WHERE key="setup_token"').fetchone()[0]
 def tearDown(self):
  if self.old is None:os.environ.pop('HOOHOO_USAGE_DB',None)
  else:os.environ['HOOHOO_USAGE_DB']=self.old
  self.tmp.cleanup()
 def setup_admin(self):
  r=self.c.post('/api/admin/setup',json={'token':self.token,'username':'admin','password':'test-only-strong-password'},headers=H);self.assertEqual(r.status_code,200);self.assertIn('HttpOnly',r.headers['Set-Cookie']);self.assertIn('Secure',r.headers['Set-Cookie'])
 def record(self):
  event=dict(id=str(uuid.uuid4()),mode='chat',status='SUCCESS',duration_ms=13,details={'user_input':'PRIVATE QUESTION','bot_output':'PRIVATE ANSWER'})
  self.assertEqual(self.anon.post('/api/usage',json=event).status_code,200);return event['id']
 def test_private_history_review_logout(self):
  self.setup_admin();event_id=self.record();url='/api/admin/details/'+event_id
  self.assertNotIn('PRIVATE',self.anon.get('/api/logs').get_data(as_text=True));self.assertEqual(self.anon.get(url).status_code,401)
  r=self.c.get(url);self.assertEqual(r.get_json()['details']['bot_output'],'PRIVATE ANSWER');self.assertEqual(r.headers['Cache-Control'],'no-store')
  self.assertEqual(self.c.post(url+'/review',json={'review':'correct'}).status_code,403)
  self.assertEqual(self.c.post(url+'/review',json={'review':'incorrect'},headers=H).status_code,200)
  self.assertEqual(self.c.get(url).get_json()['review'],'incorrect')
  self.c.post('/api/admin/logout',headers=H);self.assertEqual(self.c.get(url).status_code,401)
 def test_no_details_before_setup(self):
  event_id=self.record();self.setup_admin();self.assertIsNone(self.c.get('/api/admin/details/'+event_id).get_json()['details'])
 def test_login_setup_once_and_expiry(self):
  self.setup_admin();self.assertEqual(self.anon.post('/api/admin/setup',json={'token':self.token},headers=H).status_code,403)
  self.assertEqual(self.anon.post('/api/admin/login',json={'username':'admin','password':'wrong'},headers=H).status_code,401)
  self.assertEqual(self.anon.post('/api/admin/login',json={'username':'admin','password':'test-only-strong-password'},headers=H).status_code,200)
  with db() as c:
   self.assertNotIn('test-only-strong-password',str(c.execute('SELECT * FROM admin_config').fetchall()));c.execute('UPDATE admin_sessions SET expires=0')
  self.assertEqual(self.anon.get('/api/admin/details/a').status_code,401)
 def test_preview_is_private_bounded_and_idempotent(self):
  self.setup_admin()
  image=io.BytesIO();Image.new('RGB',(640,120),'white').save(image,format='JPEG')
  event=dict(id=str(uuid.uuid4()),mode='single',status='SUCCESS',duration_ms=1,details={'file_name':'test.jpg','previews':[{'label':'file A','data_url':'data:image/jpeg;base64,'+base64.b64encode(image.getvalue()).decode()}]})
  for _ in range(2):self.assertEqual(self.anon.post('/api/usage',json=event).status_code,200)
  detail=self.c.get('/api/admin/details/'+event['id']).get_json()['details'];url=detail['previews'][0]['url']
  self.assertNotIn('base64',str(detail));self.assertEqual(detail['previews'][0]['width'],640)
  self.assertEqual(self.anon.get(url).status_code,401)
  response=self.c.get(url);self.assertEqual(response.status_code,200);self.assertEqual(response.mimetype,'image/jpeg');self.assertEqual(response.headers['Cache-Control'],'no-store')
  self.assertEqual(Image.open(io.BytesIO(response.data)).size,(640,120))
  self.assertEqual(self.c.get(url[:-1]+'9').status_code,404)
  self.assertNotIn('preview',self.anon.get('/api/logs').get_data(as_text=True))
  with db() as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM usage_previews').fetchone()[0],1)
 def test_invalid_previews_do_not_drop_details(self):
  self.setup_admin()
  from admin_history import save_details
  for encoded in ('data:image/svg+xml;base64,abcd','data:image/jpeg;base64,!!!!','data:image/jpeg;base64,'+'a'*200001):
   event=str(uuid.uuid4());save_details(event,{'bot_output':'kept','previews':[{'data_url':encoded}]})
   self.assertEqual(self.c.get('/api/admin/details/'+event).get_json()['details']['bot_output'],'kept')
  image=io.BytesIO();Image.new('RGB',(641,1)).save(image,format='JPEG');event=str(uuid.uuid4())
  save_details(event,{'previews':[{'data_url':'data:image/jpeg;base64,'+base64.b64encode(image.getvalue()).decode()}]})
  self.assertEqual(self.c.get('/api/admin/details/'+event).get_json()['details']['previews'],[])
 def test_rate_limit_and_origin(self):
  self.assertEqual(self.c.post('/api/admin/login',json={}).status_code,403)
  for _ in range(5):self.assertEqual(self.c.post('/api/admin/login',json={},headers=H).status_code,401)
  self.assertEqual(self.c.post('/api/admin/login',json={},headers=H).status_code,429)
if __name__=='__main__':unittest.main()
