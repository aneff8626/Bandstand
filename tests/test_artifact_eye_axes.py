"""Movement-axis regression tests with no participant recordings."""
import json, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import artifact_personalization as ap
from live_artifacts import detect_events

class EyeAxisTests(unittest.TestCase):
    def setUp(self):
        self.t=np.arange(128)/256
        self.base=np.sin(2*np.pi*60*self.t[:,None])*[150,35,35,35]
        self.wave=np.exp(-.5*((self.t[:,None]-.205)/.041)**2)
        self.profile=dict(method='local-linear-v1',version=5,models={},axis_limits={'vertical':60.})

    def test_direction_reversal_does_not_cancel_axis(self):
        for sign in (-1,1):
            x=self.base+sign*self.wave*[20,38,-42,-21]
            events=detect_events(x,self.t)
            self.assertTrue(ap.default_hit('horizontal',events))
            self.assertFalse(ap.default_hit('vertical',events))
            x=self.base+sign*self.wave*[75,4,3,77]
            original=x.copy()
            self.assertFalse(ap.default_hit('vertical',detect_events(x,self.t)))
            events=detect_events(x,self.t,profile=self.profile)
            e,=[e for e in events if e['kind']=='ocular']
            self.assertTrue(ap.default_hit('vertical',[e]))
            self.assertEqual(e['channels'],['TP9','TP10'])
            self.assertLess(e['onset'],.205)
            self.assertGreater(e['offset'],.205)
            np.testing.assert_array_equal(original,x)

    def test_abstains_on_mains_motion_clipping_dropout_and_blink(self):
        pulse=self.base+self.wave*[78,4,3,77]
        clipped=pulse.copy();clipped[50,0]=725
        lost=self.t.copy();lost[40:]+=.2
        blink=self.base+(-self.wave+.75*np.exp(-.5*((self.t[:,None]-.33)/.04)**2))*[120,0,0,120]
        for x,t,moving in [(self.base,self.t,False),(pulse,self.t,True),(clipped,self.t,False),
                            (pulse,lost,False),(blink,self.t,False)]:
            events=detect_events(x,t,{'clip':724.9},athena=True,profile=self.profile,motion={'moving':moving})
            self.assertFalse(ap.default_hit('vertical',events))
            self.assertFalse(ap.default_hit('horizontal',events))
            if x is clipped:self.assertIn('signal clipping',[e['label'] for e in events])

    def test_personalization_uses_training_repetitions_only_and_matches_runtime(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);folder=root/'developer';folder.mkdir()
            t=np.arange(0,47,1/256)
            raw=np.sin(2*np.pi*60*t[:,None])*[150,35,35,35]
            cues=[];obs=[]
            for i,axis in enumerate(['left','right','up','down']*3):
                at=4+i*3.5
                for active,start in [(True,at),(False,at+2)]:
                    idx=len(cues)
                    cues.append(dict(index=idx,action='look_'+axis,active=active,onset=start,transition=True,repetition=i//4))
                    obs.append(dict(index=idx,displayed_at=start))
                vector=[20,38,-42,-21] if i%4<2 else [75,4,3,77]
                raw+=(-1)**i*np.exp(-.5*((t[:,None]-at+.09)/.041)**2)*vector
            path=folder/'test.json'
            path.write_text(json.dumps(dict(id='test',channels=ap.CHANNELS,athena=True,source='live',
                                            requested_action='eyes',cues=cues,displayed_cues=obs)))
            np.savez(folder/'test.npz',times=t,raw=raw)
            seen=[]
            original=ap.fit_eye_limit
            def track(target,obs):
                seen.append(len({o['group'] for o in obs}))
                return original(target,obs)
            with patch.object(ap,'fit_eye_limit',track):
                result=ap.evaluate(root,'test')
            self.assertEqual(seen,[2,2,2,3]*2)
            self.assertIsNone(ap.load_active(root))
            self.assertEqual(result['comparisons']['vertical']['personalized']['tp'],6)
            self.assertEqual(result['comparisons']['horizontal']['personalized']['tn'],18)
            profile=ap.activate(root,result['candidate'])
            self.assertTrue(ap.default_hit('vertical',detect_events(self.base+self.wave*[75,4,3,77],self.t,profile=profile)))
            (folder/'test.motion.json').write_text('[]')
            with self.assertRaisesRegex(ValueError,'changed'):ap.activate(root,result['candidate'])

if __name__=='__main__':unittest.main()
