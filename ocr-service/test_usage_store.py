import os, tempfile, unittest, uuid, sqlite3
from flask import Flask
from usage_store import usage
class UsageTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.path=self.tmp.name+'/usage.sqlite';self.old=os.environ.get('HOOHOO_USAGE_DB');os.environ['HOOHOO_USAGE_DB']=self.path
  self.app=Flask(__name__);self.app.register_blueprint(usage);self.client=self.app.test_client()
 def tearDown(self):
  if self.old is None:os.environ.pop('HOOHOO_USAGE_DB',None)
  else:os.environ['HOOHOO_USAGE_DB']=self.old
  self.tmp.cleanup()
 def event(self,mode='single'):return dict(id=str(uuid.uuid4()),mode=mode,status='SUCCESS',duration_ms=123,wrong_count=2)
 def test_four_modes_persist_across_app_restart_and_retry(self):
  for mode in ['single','compare','text-proofreader','chat']:
   record=self.event(mode);record['document_text']='DO NOT STORE';record['message']='PRIVATE'
   for _ in range(2):self.assertEqual(self.client.post('/api/usage',json=record).status_code,200)
  new_app=Flask('restarted');new_app.register_blueprint(usage)
  rows=new_app.test_client().get('/api/logs').get_json()['logs'];self.assertEqual(len(rows),4);self.assertEqual(len(set(r['flow_name'] for r in rows)),4)
  with sqlite3.connect(self.path) as c:
   raw=str(c.execute('select * from usage_events').fetchall());self.assertNotIn('DO NOT STORE',raw);self.assertNotIn('PRIVATE',raw)
 def test_partial_and_failure_are_not_success(self):
  r=self.event();r.update(status='ERROR',outcome='partial',wrong_count=None);self.client.post('/api/usage',json=r)
  log=self.client.get('/api/logs').get_json()['logs'][0];self.assertEqual(log['status'],'ERROR');self.assertFalse(log['metadata']['count_recorded'])
 def test_invalid_records_rejected(self):
  for update in [{'mode':'invented'},{'duration_ms':-1},{'duration_ms':True},{'wrong_count':-1},{'id':'bad'},{'status':'fake'}]:
   r=self.event();r.update(update);self.assertEqual(self.client.post('/api/usage',json=r).status_code,400)
if __name__=='__main__':unittest.main()
