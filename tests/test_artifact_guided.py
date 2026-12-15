import json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
from developer_capture import DeveloperCapture,cue_plan

class GuidedArtifacts(unittest.TestCase):
 def test_blink_five_repetitions_and_countdowns(self):
  cues=cue_plan('blink',100,guided=True)
  self.assertEqual([c['onset'] for c in cues if c['active']],[100,104,108,112,116])
  self.assertEqual([c['label'] for c in cues[:5]],['Blink','Relax','Ready','Set','Blink'])
  self.assertEqual(cues[-1]['label'],'Relax')
 def test_hold_then_stop_and_prepare(self):
  for action,label in [('jaw_clench','Clench'),('smile','Smile'),('talking','Count aloud'),('look_left','Look left')]:
   cues=cue_plan(action,100,guided=True)
   self.assertEqual([c['label'] for c in cues[:5]],[label,label,'Center' if action.startswith('look_') else 'Stop','Ready','Set'])
   self.assertEqual(sum(c['active'] and c['transition'] for c in cues),5)
   self.assertEqual(sum(not c['active'] and c['transition'] for c in cues),5)
   self.assertFalse(cues[-1]['active'])
 def test_persist_context_and_cues(self):
  with tempfile.TemporaryDirectory() as root:
   d=Path(root)/'data'/'session-1';d.mkdir(parents=True);(d/'session.json').write_text('{}')
   capture=DeveloperCapture(root)
   with patch('developer_capture.time.time',return_value=100):
    capture.start('smile','live',metadata={'subject_id':'fixture-1','experiment_session_id':'session-1'},guided=True)
    self.assertEqual(capture.current['ends'],133)
    result=capture.finish(cancel=True)
   saved=json.loads((capture.root/(result['id']+'.json')).read_text())
   self.assertEqual(saved['participant']['subject_id'],'fixture-1')
   self.assertEqual(saved['participant']['experiment_session_id'],'session-1')
   self.assertEqual(saved['presentation'],'guided-v2')
   self.assertTrue(saved['cancelled'])
 def test_invalid_link_and_nonlive_refused_before_start(self):
  with tempfile.TemporaryDirectory() as root:
   capture=DeveloperCapture(root)
   for ident in ('../bad','nonexistent'):
    with self.assertRaises(ValueError):capture.start('blink','live',metadata={'experiment_session_id':ident},guided=True)
   with self.assertRaises(ValueError):capture.start('blink','simulation',guided=True)
   self.assertIsNone(capture.current)
if __name__=='__main__':unittest.main()
