import tempfile,unittest
from unittest.mock import patch
import numpy as np
from developer_capture import DeveloperCapture,cue_plan
from artifact_explorer import explore_artifact,artifact_history
from analysis import FS

class ArtifactExplorerTests(unittest.TestCase):
 def fixture(self,root,action='blink',clipped=False):
  c=DeveloperCapture(root)
  with patch('developer_capture.time.time',return_value=100):c.start(action,'live')
  t=100+np.arange(28*FS)/FS
  x=np.tile((2*np.sin(2*np.pi*10*t))[:,None],(1,4))
  x[t>=108]+=10*np.sin(2*np.pi*35*t[t>=108,None])
  for cue in c.current['cues']:
   c.cue(dict(capture_id=c.current['id'],index=cue['index'],displayed_at=cue['onset']))
   if cue.get('active',False) and cue.get('transition',False):x+=30*np.exp(-((t-cue['onset']-.15)/.09)**2)[:,None]
  if clipped:x[:,1]=1000
  c.add(t,x,x)
  with patch('developer_capture.time.time',return_value=129):r=c.finish()
  return c,r
 def test_direction_hold_release_plan(self):
  for action in ('look_up','look_down','look_left','look_right','smile','talking','jaw_clench'):
   cues=cue_plan(action,100)
   self.assertEqual(sum(v['transition'] for v in cues),10)
   self.assertEqual([v['active'] for v in cues[:4]],[True,True,False,False])
   if action.startswith('look_'):self.assertEqual(cues[0]['target'],action[5:]);self.assertEqual(cues[2]['target'],'center')
 def test_real_save_reload_waveform_spectrum(self):
  with tempfile.TemporaryDirectory() as root:
   c,r=self.fixture(root)
   out=explore_artifact(c.root,r['id'])
   self.assertEqual(len(artifact_history(c.root)),1)
   self.assertEqual(out['waveform'][0]['n'],10)
   peak=np.argmax(out['waveform'][0]['mean'])
   self.assertAlmostEqual(out['times'][peak],.15,delta=.05)
   f=np.asarray(out['frequencies']);i=np.argmin(abs(f-35))
   self.assertGreater(out['spectra'][0]['action']['psd'][i],out['spectra'][0]['rest']['psd'][i]+10)
   self.assertEqual(out['frequencies'][-1],100)
 def test_clipped_channel_abstains_others_retained(self):
  with tempfile.TemporaryDirectory() as root:
   c,r=self.fixture(root,clipped=True);out=explore_artifact(c.root,r['id'])
   self.assertIsNone(out['waveform'][1]['mean']);self.assertIsNone(out['spectra'][1]['action']['psd'])
   self.assertEqual(out['waveform'][0]['n'],10)
 def test_late_unobserved_cues_not_treated_as_true_onsets(self):
  import json
  with tempfile.TemporaryDirectory() as root:
   c,r=self.fixture(root);p=c.root/(r['id']+'.json');r['displayed_cues']=[];p.write_text(json.dumps(r))
   out=explore_artifact(c.root,r['id']);self.assertIsNone(out['waveform'][0]['mean'])
 def test_bad_ids_rejected(self):
  for value in ('../secret','/tmp/a',None):
   with self.assertRaises(ValueError):explore_artifact('/tmp',value)
