import json,tempfile,time,unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from engine import Engine
from personal import PersonalActivities
from preview_storage import preview_root,recording_directory

class PreviewStorage(unittest.TestCase):
 def test_lab_preview_stays_temporary_and_live_stays_archived(self):
  with tempfile.TemporaryDirectory() as tmp,patch('engine.DATA_ROOT',Path(tmp)):
   e=Engine()
   for source in ['simulation','live']:
    e.switch_source(source);ts=time.time()-3+np.arange(4*256)/256;x=np.stack([3*np.sin(2*np.pi*(8+i)*ts) for i in range(4)],axis=1)
    e.ingest(ts,x)
    r=e.begin({'protocol':'oddball','allow_noisy_start':True});path=e.session_directory();e.stop()
    self.assertTrue((path/'session.json').exists());self.assertTrue((path/'analysis.json').exists());self.assertEqual(path.is_relative_to(Path(tmp)),source=='live')
    e.export('processed')
 def test_personal_preview_history_works_without_permanent_save(self):
  with tempfile.TemporaryDirectory() as tmp:
   p=PersonalActivities(Path(tmp));archive=p.root
   record=dict(id='preview',source='simulation',kind='eeg_profile',created=time.time(),plan=[('Rest',10)],clips=[],ratings={},running=True)
   p.current=record;p.write(archive/'active.json',record);p.record_raw([time.time()],[[1,2,3,4]])
   p.finish('Completed');self.assertEqual(list(archive.glob('record-*')),[]);self.assertFalse((archive/'active.json').exists());self.assertFalse((archive/'preview-eeg.jsonl.gz').exists());self.assertEqual(p.history()[0]['id'],'preview')
   fresh=PersonalActivities(Path(tmp));self.assertIsNone(fresh.current)
 def test_live_and_archived_simulation_paths_unchanged(self):
  with tempfile.TemporaryDirectory() as tmp:
   session={'id':'record','source':'simulation'};self.assertEqual(recording_directory(tmp,session,archived=True),Path(tmp)/'record');self.assertNotEqual(recording_directory(tmp,session),Path(tmp)/'record')
   self.assertEqual(recording_directory(tmp,{'id':'real','source':'live'}),Path(tmp)/'real')
if __name__=='__main__':unittest.main()
