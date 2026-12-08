import json
from datetime import datetime, timedelta, timezone
from test_admin_history import AdminTests
from admin_history import db
from preview_retention import prune_expired_previews


class RetentionTests(AdminTests):
 def test_only_older_than_90_days_previews_are_removed(self):
  self.setup_admin()
  now=datetime(2026,12,8,7,0,tzinfo=timezone.utc)
  with db() as c:
   for name,age in [('old',timedelta(days=90,seconds=1)),('boundary',timedelta(days=90)),('recent',timedelta(days=89)),('future',timedelta(days=-1))]:
    c.execute('INSERT INTO usage_events VALUES (?,?,?,?,?,?,?)',(name,(now-age).isoformat(),'single','SUCCESS',10,1,'complete'))
    c.execute('INSERT INTO usage_details VALUES (?,?,?)',(name,json.dumps({'bot_output':'KEEP','corrections':[]}), 'correct'))
    for slot in range(2):c.execute('INSERT INTO usage_previews VALUES (?,?,?,?,?,?)',(name,slot,b'test',1,1,'A'))
  self.assertEqual(prune_expired_previews(now),2)
  self.assertEqual(prune_expired_previews(now),0)
  with db() as c:
   self.assertEqual(c.execute('SELECT COUNT(*) FROM usage_events').fetchone()[0],4)
   self.assertEqual(c.execute('SELECT COUNT(*) FROM usage_details WHERE review="correct"').fetchone()[0],4)
   self.assertEqual(c.execute('SELECT DISTINCT id FROM usage_previews ORDER BY id').fetchall(),[('boundary',),('future',),('recent',)])
 def test_expired_image_is_not_served_before_sweep(self):
  self.setup_admin();event=self.record()
  with db() as c:
   c.execute('UPDATE usage_events SET timestamp=? WHERE id=?',((datetime.now(timezone.utc)-timedelta(days=91)).isoformat(),event))
   c.execute('INSERT INTO usage_previews VALUES (?,?,?,?,?,?)',(event,0,b'test',1,1,'A'))
  self.assertEqual(self.c.get('/api/admin/details/'+event).get_json()['details']['previews'],[])
  self.assertEqual(self.c.get('/api/admin/details/'+event+'/preview/0').status_code,404)
