import json,tempfile,unittest,threading
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import numpy as np
from developer_capture import DeveloperCapture,cue_plan,ACTIONS
from artifact_explorer import explore_artifact,artifact_history
from session_store import delete_session
from analysis import FS

class ArtifactResults(unittest.TestCase):
 def fixture(self,root,action='look_left',missing=False,gap=False):
  c=DeveloperCapture(root)
  with patch('developer_capture.time.time',return_value=100):c.start(action,'live',guided=True,metadata={'subject_id':'fixture'})
  t=100+np.arange(33*FS)/FS;x=np.zeros((len(t),4))
  x[:]=np.sin(2*np.pi*10*t)[:,None]*2
  for cue in c.current['cues']:
   if not missing:c.cue(dict(capture_id=c.current['id'],index=cue['index'],displayed_at=cue['onset']))
   if cue['active'] and cue['transition']:
    keep=(t>=cue['onset'])&(t<cue['onset']+2)
    x[keep,1]+=80;x[keep,2]-=60;x[keep,0]+=20*np.sin(2*np.pi*40*t[keep])
  if gap:
   keep=~((t>108.2)&(t<108.3));t=t[keep];x=x[keep]
  c.add(t,x,x)
  with patch('developer_capture.time.time',return_value=133):r=c.finish()
  path=c.root/(r['id']+'.json');r['artifact_annotations']=[dict(onset=108.1,offset=108.3,label='possible eye movement',channels=['AF7'])];path.write_text(json.dumps(r))
  return c,r,explore_artifact(c.root,r['id'])
 def test_directional_return_and_voltage_alignment(self):
  with tempfile.TemporaryDirectory() as root:
   c,r,out=self.fixture(root)
   self.assertEqual(out['waveform'][1]['n'],5);self.assertEqual(out['return_waveform'][1]['n'],5)
   i=np.argmin(abs(np.asarray(out['times'])-.25))
   self.assertAlmostEqual(out['waveform'][1]['mean'][i],80,delta=2)
   self.assertAlmostEqual(out['return_waveform'][1]['mean'][i],-80,delta=2)
   self.assertEqual(len(out['examples']),5)
   self.assertEqual(out['detection']['flagged'],1);self.assertEqual(out['detection']['eligible'],5);self.assertEqual(out['detection']['percent'],20)
   self.assertTrue(out['examples'][0]['flagged']);self.assertFalse(out['examples'][1]['flagged'])
   first=out['examples'][0];self.assertAlmostEqual(first['markers'][0]['time'],0)
   self.assertAlmostEqual(first['markers'][1]['time'],2)
   self.assertIn('Center',first['markers'][1]['label']);self.assertAlmostEqual(first['highlights'][0]['start'],.1)
   self.assertEqual(artifact_history(c.root)[0]['subject_id'],'fixture')
 def test_legacy_missing_action_keeps_history_and_results_available(self):
  with tempfile.TemporaryDirectory() as root:
   c,r,out=self.fixture(root,'blink');p=c.root/(r['id']+'.json')
   r['requested_action']=None;r['action']='blink';p.write_text(json.dumps(r))
   self.assertEqual(artifact_history(c.root)[0]['requested_action'],'blink')
   self.assertEqual(explore_artifact(c.root,r['id'])['action'],'blink')
   r['action']=None;p.write_text(json.dumps(r))
   self.assertEqual(artifact_history(c.root)[0]['requested_action'],'unknown')
   self.assertEqual(explore_artifact(c.root,r['id'])['action'],'unknown')
 def test_power_density_matches_known_sine_energy(self):
  with tempfile.TemporaryDirectory() as root:
   c,r,out=self.fixture(root,'jaw_clench')
   f=np.asarray(out['frequencies']);power=np.asarray(out['spectra'][0]['action']['psd'])
   self.assertAlmostEqual(power[(f>=38)&(f<=42)].sum(),200,delta=.01)
   self.assertEqual(out['return_waveform'][0]['n'],5)
 def test_missing_cues_and_gaps_do_not_enter_average(self):
  with tempfile.TemporaryDirectory() as root:
   c,r,out=self.fixture(root,missing=True)
   self.assertIsNone(out['waveform'][1]['mean']);self.assertIsNone(out['spectra'][0]['action']['psd'])
   self.assertFalse(out['examples'][0]['markers'][0]['observed'])
  with tempfile.TemporaryDirectory() as root:
   c,r,out=self.fixture(root,gap=True)
   self.assertEqual(out['waveform'][1]['n'],4)
   self.assertIn(None,out['examples'][0]['values'][1]);json.dumps(out,allow_nan=False)
 def test_all_new_directions_hold_return_and_stop(self):
  for action in [f'head_{d}' for d in ['left','right','up','down']]+[f'tongue_{d}' for d in ['left','right','up','down','out_pressed','out_open']]:
   self.assertIn(action,ACTIONS);cues=cue_plan(action,100,True)
   self.assertEqual(sum(c['active'] and c['transition'] for c in cues),5)
   self.assertEqual(cues[2]['label'],'Center' if action.startswith('head_') else 'Relax')
   self.assertEqual(cues[-1]['label'],'Relax')
 def test_delete_only_selected_artifact(self):
  with tempfile.TemporaryDirectory() as root:
   c,r,out=self.fixture(root);sentinel=c.root/'other.json';sentinel.write_text('{}')
   engine=SimpleNamespace(lock=threading.RLock(),developer=c,session=None,personal=SimpleNamespace(current=None),typing=SimpleNamespace(running=False))
   body={'id':r['id'],'kind':'artifact','confirmation':r['id']}
   c.current={'id':r['id']}
   with self.assertRaises(ValueError):delete_session(engine,body,Path(root)/'data')
   c.current=None;delete_session(engine,body,Path(root)/'data')
   self.assertFalse((c.root/(r['id']+'.npz')).exists());self.assertTrue(sentinel.exists())
if __name__=='__main__':unittest.main()
