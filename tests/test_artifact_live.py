import tempfile,unittest
from unittest.mock import patch
import numpy as np
from developer_capture import DeveloperCapture,MOVEMENT_CONDITIONS
from artifact_explorer import explore_artifact
from analysis import FS

class ArtifactLive(unittest.TestCase):
 def capture(self,root,action='eyes'):
  c=DeveloperCapture(root)
  with patch('developer_capture.time.time',return_value=100):c.start(action,'live',guided='grouped-v3')
  return c
 def samples(self,c,end):
  t=np.arange(100,end,1/FS);x=np.tile(2*np.sin(2*np.pi*10*t)[:,None],(1,4))
  for cue in c.current['cues']:
   if cue['active'] and cue['transition']:
    offset=40 if cue.get('action')=='look_left' else -40 if cue.get('action')=='look_right' else 20
    x[(t>=cue['onset'])&(t<cue['onset']+2),1]+=offset
  return t,x
 def test_group_schedule_balanced_and_labelled_return(self):
  for family,conditions in MOVEMENT_CONDITIONS.items():
   with tempfile.TemporaryDirectory() as root:
    c=self.capture(root,family);cues=c.current['cues']
    self.assertEqual([q['action'] for q in cues if q['active'] and q['transition']],conditions*3)
    for i in range(0,len(cues),5):
     self.assertEqual(cues[i]['action'],cues[i+2]['action']);self.assertFalse(cues[i+2]['active'])
    self.assertEqual(cues[-1]['label'],'Relax')
 def test_live_prefix_no_future_and_separate_opposite_directions(self):
  with tempfile.TemporaryDirectory() as root:
   c=self.capture(root);ident=c.current['id']
   # Only cues that have actually been displayed are eligible.
   for q in c.current['cues']:
    if q['onset']<110:c.cue({'capture_id':ident,'index':q['index'],'displayed_at':q['onset']})
   t,x=self.samples(c,109);c.add(t,x,x)
   early=c.live_results(ident)
   self.assertIsNone(early)
   t,x=self.samples(c,119);c.rows=[];c.add(t,x,x)
   for q in c.current['cues']:
    if q['onset']<119:c.cue({'capture_id':ident,'index':q['index'],'displayed_at':q['onset']})
   left=c.live_results(ident,'look_left');right=c.live_results(ident,'look_right')
   self.assertEqual(left['waveform'][1]['n'],1);self.assertEqual(right['waveform'][1]['n'],1)
   self.assertGreater(np.mean(left['waveform'][1]['mean'][FS//2:FS]),35)
   self.assertLess(np.mean(right['waveform'][1]['mean'][FS//2:FS]),-35)
   self.assertNotIn('examples',left);self.assertIsNone(c.live_results(ident,'look_down'))
   with patch('developer_capture.time.time',return_value=119):saved=c.finish(cancel=True)
   unfiltered=c.live_results(ident,'look_left',notch=False)
   raw=explore_artifact(c.root,ident)
   np.testing.assert_allclose(raw['by_condition']['look_left']['waveform'][1]['mean'],unfiltered['waveform'][1]['mean'])
   replay=explore_artifact(c.root,ident,filters={'notch':True})
   np.testing.assert_allclose(replay['by_condition']['look_left']['waveform'][1]['mean'],left['waveform'][1]['mean'])
 def test_per_electrode_clip_flat_and_gap_rejection_keeps_intended_movement(self):
  with tempfile.TemporaryDirectory() as root:
   c=self.capture(root);ident=c.current['id'];t,x=self.samples(c,111)
   for q in c.current['cues']:
    if q['onset']<111:c.cue({'capture_id':ident,'index':q['index'],'displayed_at':q['onset']})
   x[:,0]=1000;x[:,2]=0;c.add(t,x,x)
   d=c.live_results(ident,'look_left')
   self.assertEqual([v['n'] for v in d['waveform']],[0,1,0,1])
   self.assertEqual(d['waveform'][0]['excluded'],1)
   self.assertIsNone(c.live_results('other'))
if __name__=='__main__':unittest.main()
