import unittest
import numpy as np
from analysis import FS
from live_artifacts import detect_events, ocular_event

class ScopedArtifactsTests(unittest.TestCase):
    def setUp(self):
        self.t=np.arange(FS//2)/FS
        self.clean=np.tile((10*np.sin(2*np.pi*10*self.t))[:,None],(1,4))
    def test_single_channel_noise_does_not_spread(self):
        x=self.clean.copy();x[50:55,0]=999
        events=detect_events(x,self.t)
        self.assertTrue(events)
        self.assertTrue(all(e['channels']==['TP9'] for e in events))
        self.assertEqual(events[0]['onset'],self.t[50])
        self.assertEqual(events[0]['offset'],self.t[54])
    def test_matched_pulse_is_probable_blink(self):
        x=self.clean.copy(); pulse=180*np.exp(-((self.t-.23)/.05)**2)
        x[:,1]=pulse; x[:,2]=pulse*.9
        event=ocular_event(x,self.t)
        self.assertEqual(event['label'],'probable blink')
        self.assertEqual(len(event['channels']),4)
    def test_opposed_step_is_possible_horizontal_saccade(self):
        x=self.clean.copy();step=160/(1+np.exp(-(self.t-.2)/.01))
        x[:,1]=step;x[:,2]=-step
        self.assertEqual(ocular_event(x,self.t)['label'],'possible horizontal saccade')
    def test_frontal_muscle_suppresses_eye_label(self):
        x=self.clean.copy();pulse=180*np.exp(-((self.t-.23)/.05)**2)
        muscle=150*np.sin(2*np.pi*35*self.t)
        x[:,1]=pulse+muscle;x[:,2]=pulse+muscle
        events=detect_events(x,self.t)
        self.assertTrue(any(e['label']=='Muscle tension' for e in events))
        self.assertFalse(any(e['kind']=='ocular' for e in events))
    def test_temporal_muscle_does_not_suppress_frontal_blink(self):
        x=self.clean.copy();pulse=180*np.exp(-((self.t-.23)/.05)**2)
        x[:,1]=pulse;x[:,2]=pulse;x[:,0]=150*np.sin(2*np.pi*35*self.t)
        events=detect_events(x,self.t)
        self.assertTrue(any(e['label']=='probable blink' for e in events))
        self.assertTrue(any(e['label']=='Muscle tension' for e in events))

class ClippedBlinkTests(unittest.TestCase):
    def setUp(self):
        self.t=np.arange(FS//2)/FS
        self.x=np.tile((6*np.sin(2*np.pi*10*self.t))[:,None],(1,4))
        self.pulse=np.minimum(725,1150*np.exp(-((self.t-.24)/.055)**2))

    def detect(self,x):
        return detect_events(x,self.t,{'clip':724.9})

    def test_clipped_pulse_preserves_raw_and_hard_flags(self):
        for pair,names in [((0,3),['TP9','TP10']),((1,2),['AF7','AF8'])]:
            for sign in (-1,1):
                x=self.x.copy()
                x[:,pair]=sign*self.pulse[:,None]
                original=x.copy()
                events=self.detect(x)
                blink=next(e for e in events if e['label']=='probable blink')
                self.assertEqual(blink['clipped_channels'],names)
                self.assertEqual([e['channels'][0] for e in events if e['label']=='signal clipping'],names)
                self.assertLess(blink['onset'],.24)
                self.assertGreater(blink['offset'],.24)
                np.testing.assert_equal(original,x)

    def test_temporal_pair_with_frontal_clipping_and_mains(self):
        x=self.x.copy()
        x[:,1]=self.pulse
        x[:,(0,3)]=(-190*np.exp(-((self.t-.22)/.055)**2)+44*np.exp(-((self.t-.35)/.08)**2))[:,None]
        x[:,0]+=80*np.sin(2*np.pi*60*self.t)
        events=self.detect(x)
        self.assertTrue(any(e['label']=='probable blink' and e['channels']==['TP9','TP10'] for e in events))
        self.assertTrue(any(e['label']=='signal clipping' and e['channels']==['AF7'] for e in events))

    def test_clipping_alone_is_not_a_blink(self):
        for v in [725*(self.t<.03),np.full(len(self.t),725.),725*(self.t>.15),725*((self.t>.17)&(self.t<.32)),
                  np.clip(1100*np.sin(2*np.pi*34*self.t),-725,725)]:
            x=self.x.copy()
            x[:,(0,3)]=v[:,None]
            self.assertFalse(any(e['kind']=='ocular' for e in self.detect(x)))
        x=self.x.copy()
        x[:,0]=self.pulse
        self.assertFalse(any(e['kind']=='ocular' for e in self.detect(x)))
        x[:,3]=self.pulse
        x[60,3]=np.nan
        self.assertFalse(any(e['kind']=='ocular' for e in self.detect(x)))

class LateralAnnotationTests(unittest.TestCase):
    def setUp(self):
        self.t=np.arange(FS//2)/FS
        self.step=1/(1+np.exp(-(self.t-.24)/.009))
        self.x=self.step[:,None]*np.array([18,67,-32,-19])

    def test_small_asymmetric_movement_and_reverse(self):
        for sign in (1,-1):
            events=detect_events(sign*self.x,self.t)
            side=next(e for e in events if 'horizontal' in e['label'])
            self.assertEqual(side['channels'],['AF7','AF8'])
            self.assertLess(side['onset'],.24)
            self.assertGreater(side['offset'],.24)
            self.assertLess(side['offset']-side['onset'],.15)

    def test_lateral_requires_corroboration_and_good_signal(self):
        opposite=self.x.copy();opposite[:,[0,3]]*=-1
        broken=self.x.copy();broken[10,2]=np.nan
        for x,moving in ((self.x,True),(opposite,False),(broken,False)):
            events=detect_events(x,self.t,motion={'moving':moving})
            self.assertFalse(any('horizontal' in e['label'] for e in events))

class AthenaBlinkTests(unittest.TestCase):
    def setUp(self):
        self.t=np.arange(FS//2)/FS
        self.x=np.tile((4*np.sin(2*np.pi*10*self.t))[:,None],(1,4))
        self.dip=-68*np.exp(-.5*((self.t-.20)/.024)**2)
        self.pulse=self.dip+27*np.exp(-.5*((self.t-.314)/.053)**2)
        self.x[:,0]=self.pulse
        self.x[:,3]=.91*self.pulse+np.cos(2*np.pi*7*self.t)

    def blinks(self,**kwargs):
        return [e for e in detect_events(self.x,self.t,{'clip':724.9},**kwargs)
                if e['label']=='probable blink']

    def test_short_shared_dip_rebound_athena_only(self):
        original=self.x.copy()
        self.assertFalse(self.blinks())
        blink,=self.blinks(athena=True)
        self.assertEqual(blink['channels'],['TP9','TP10'])
        self.assertLess(blink['onset'],.20)
        self.assertGreater(blink['offset'],.30)
        np.testing.assert_array_equal(self.x,original)

    def test_abstain_on_movement_gaps_and_bad_samples(self):
        self.assertFalse(self.blinks(athena=True,motion={'moving':True}))
        self.t[62:]+=.05
        self.assertFalse(self.blinks(athena=True))
        self.t[62:]-=.05
        self.x[70,3]=np.nan
        self.assertFalse(self.blinks(athena=True))

    def test_lookalikes(self):
        for impostor in (self.dip, self.pulse*0, 60*(self.t>.2),
                         65*np.sin(2*np.pi*6*self.t),self.pulse+120*np.sin(2*np.pi*32*self.t)):
            self.x[:,3]=impostor
            self.assertFalse(self.blinks(athena=True))
            self.x[:,0]=impostor
            self.assertFalse(self.blinks(athena=True))
            self.x[:,0]=self.pulse
