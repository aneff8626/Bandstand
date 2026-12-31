import time, unittest
import numpy as np
from test_analysis import Engine, FS

class LiveArtifactTests(unittest.TestCase):
    def test_contact_card_distinguishes_blink_from_poor_fit(self):
        e=Engine(); t=np.arange(FS)/FS
        x=np.tile((6*np.sin(2*np.pi*10*t))[:,None],(1,4))
        x[:,(0,3)]=np.minimum(725,1100*np.exp(-((t-.75)/.055)**2))[:,None]
        e.raw.extend(x);e.times.extend(time.time()-1+t);e.athena=object()
        self.assertEqual(e.contact_state()[0]['state'],'?')
        e.update_artifact_regions(e.live_artifact_events())
        for i in (0,3):
            self.assertEqual(e.contact_state()[i]['state'],'Probable blink')
            self.assertEqual(e.contact_state()[i]['level'],'red')
        e.raw[-1][0]=725
        e.raw[-1][1]=725
        self.assertEqual(e.contact_state()[0]['state'],'?')
        self.assertEqual(e.contact_state()[1]['state'],'?')
        self.assertEqual(e.contact_state()[3]['state'],'Probable blink')
        for row in e.raw:row[3]*=.5
        self.assertEqual(e.contact_state()[3]['state'],'Probable blink')
        for row in e.raw:row[3]=0
        self.assertEqual(e.contact_state()[3]['state'],'Electrode contact')

    def test_line_noise_uses_real_notch_and_retains_raw_flags(self):
        from analysis import Filters,artifacts
        e=Engine()
        t=np.arange(FS*3)/FS
        x=np.tile((12*np.sin(2*np.pi*10*t))[:,None],(1,4))
        x[:,1]+=100*np.sin(2*np.pi*60*t)
        x[:,2]+=100*np.sin(2*np.pi*35*t)
        e.raw.extend(x);e.times.extend(time.time()-3+t);e.spectral.extend(Filters(True).process(x))
        events=e.live_artifact_events()
        self.assertEqual([r['channels'] for r in events if r.get('mains_only')],[['AF7']])
        self.assertTrue(any(r['label']=='Muscle tension' for r in events))
        self.assertIn('large EEG transient / possible contact noise',artifacts(x,t,None,[1]))
        e.raw[-3][1]=725
        e.athena=object()
        self.assertIn('signal clipping',e.live_artifacts())
        self.assertEqual(e.contact_state()[1]['level'],'red')
        self.assertFalse(any(r.get('mains_only') for r in e.live_artifact_events()))

    def test_line_filter_preserves_other_transients_and_dropouts(self):
        from analysis import Filters
        e=Engine()
        t=np.arange(FS*3)/FS
        x=np.tile((100*np.sin(2*np.pi*60*t))[:,None],(1,4))
        x[-65:-60,0]+=190
        x[-120,3]=np.nan
        e.raw.extend(x);e.times.extend(time.time()-3+t);e.spectral.extend(Filters(True).process(x))
        nonline={r['channels'][0]:r['label'] for r in e.live_artifact_events() if not r.get('mains_only')}
        self.assertIn('TP9',nonline)
        self.assertIn('data loss',nonline['TP10'])
    def test_current_artifact_clears_without_history_latch(self):
        e=Engine(); t=np.arange(FS)/FS
        clean=np.tile((20*np.sin(2*np.pi*10*t))[:,None],(1,4))
        e.raw.extend(clean.tolist()); e.times.extend((time.time()-1+t).tolist())
        self.assertEqual(e.live_artifacts(),[])
        e.raw[-1]=[1000]*4
        self.assertIn('signal clipping',e.live_artifacts())
        e.raw.extend(clean[:FS//2].tolist())
        e.times.extend((time.time()-.5+t[:FS//2]).tolist())
        self.assertEqual(e.live_artifacts(),[])
    def test_stale_signal_clears_indicator(self):
        e=Engine(); e.raw.extend([[1000]*4]*FS); e.times.extend([time.time()-3]*FS)
        self.assertEqual(e.live_artifacts(),[])

class MotionTests(unittest.TestCase):
    def test_stationary_gravity_is_not_movement(self):
        e=Engine()
        for _ in range(3): e.ingest_motion({'sensor':'acc','received':time.time(),'values':[[0,0,1]]*3})
        self.assertTrue(e.motion_state()['available'])
        self.assertFalse(e.motion_state()['moving'])
    def test_rotation_and_stale_sensor(self):
        e=Engine()
        for _ in range(3): e.ingest_motion({'sensor':'gyro','received':time.time(),'values':[[0,20,0]]*3})
        self.assertTrue(e.motion_state()['moving'])
        e.motion_samples['gyro'].clear()
        e.ingest_motion({'sensor':'gyro','received':time.time()-2,'values':[[0,20,0]]*3})
        self.assertFalse(e.motion_state()['moving'])
    def test_large_eeg_is_not_called_head_movement(self):
        from analysis import artifacts
        t=np.arange(FS)/FS
        x=np.tile((100*np.sin(2*np.pi*4*t))[:,None],(1,4))
        reasons=artifacts(x)
        self.assertIn('large EEG transient / possible contact noise',reasons)
        self.assertFalse(any('movement' in reason for reason in reasons))

class ArtifactRegionTests(unittest.TestCase):
    def test_region_tracks_data_clock_and_stops_growing(self):
        e=Engine(); e.times.extend([100,100.5]); e.update_artifact_regions(['probable blink'])
        self.assertEqual(e.artifact_regions[0]['onset'],100)
        e.times.append(100.75); e.update_artifact_regions(['probable blink'])
        self.assertEqual(len(e.artifact_regions),1)
        self.assertEqual(e.artifact_regions[0]['offset'],100.75)
        e.times.append(101); e.update_artifact_regions([])
        self.assertFalse(e.artifact_regions[0]['active'])
        self.assertEqual(e.artifact_regions[0]['offset'],100.75)
        e.times.append(102); e.update_artifact_regions(['probable blink'])
        self.assertEqual(len(e.artifact_regions),2)
    def test_regions_expire_and_source_switch_clears(self):
        e=Engine(); e.times.extend([100,100.5]); e.update_artifact_regions(['probable blink'])
        e.times.append(112); e.update_artifact_regions([])
        self.assertEqual(len(e.artifact_regions),0)
        e.update_artifact_regions(['probable blink']); e.switch_source('simulation')
        self.assertEqual(len(e.artifact_regions),0)


def setUpModule():
 import tempfile
 from pathlib import Path
 from unittest.mock import patch
 global _private_tmp,_private_patch
 _private_tmp=tempfile.TemporaryDirectory()
 _private_patch=patch('engine.DATA_ROOT',Path(_private_tmp.name)/'data');_private_patch.start()

def tearDownModule():
 _private_patch.stop();_private_tmp.cleanup()

class ContactCauseTests(unittest.TestCase):
    def test_matching_muscle_wins_even_when_contact_was_flagged_first(self):
        e=Engine(); t=np.arange(FS)/FS; times=time.time()-1+t
        x=np.tile((10*np.sin(2*np.pi*10*t))[:,None],(1,4))
        x[-50,:]=280
        e.raw.extend(x);e.times.extend(times)
        e.update_artifact_regions([dict(label=label,onset=times[-80],offset=times[-1],channels=['TP9'],kind='noise')
                                   for label in ('Contact / electrode noise','Muscle tension')])
        self.assertEqual(e.contact_state()[0]['state'],'Muscle')
        self.assertEqual(e.contact_state()[3]['state'],'?')
        self.assertEqual(e.contact_state()[0]['level'],'yellow')

class AthenaRefreshTests(unittest.TestCase):
    def test_refresh_recovers_short_pulse_only_once(self):
        e=Engine()
        e.athena=object()
        t=np.arange(FS)/FS
        x=np.tile((5*np.sin(2*np.pi*10*t))[:,None],(1,4))
        x[:,(0,3)]=(-72*np.exp(-.5*((t-.45)/.024)**2)+30*np.exp(-.5*((t-.56)/.06)**2))[:,None]
        times=time.time()-1+t
        e.raw.extend(x[:128]);e.times.extend(times[:128])
        e.update_artifact_regions(e.live_artifact_events())
        self.assertFalse(e.artifact_regions)
        e.raw.extend(x[128:]);e.times.extend(times[128:])
        e.update_artifact_regions(e.live_artifact_events())
        e.update_artifact_regions(e.live_artifact_events())
        self.assertEqual([r['label'] for r in e.artifact_regions],['probable blink'])

class SpectrumHistoryTests(unittest.TestCase):
    def test_cached_spectrum_has_its_own_event_offsets_and_contact(self):
        e=Engine()
        t=time.time()-5+np.arange(5*FS)/FS
        x=np.tile((10*np.sin(2*np.pi*10*np.arange(len(t))/FS))[:,None],(1,4))
        def feed(a,b):
            e.times.extend(t[a:b]);e.raw.extend(x[a:b]);e.spectral.extend(x[a:b])
        feed(0,4*FS)
        clean=e.live_spectra(False)
        x[4*FS+5,1]=1100
        feed(4*FS,4*FS+24)
        event=dict(label='Head movement',channels=['AF7'],kind='noise',onset=t[4*FS],offset=e.times[-1])
        e.update_artifact_regions([event])
        self.assertIs(clean,e.live_spectra(False))
        self.assertEqual(e._spectrum_cache[2]['artifact_regions'],[])
        self.assertEqual(e._spectrum_cache[2]['contact'][1]['level'],'green')
        feed(4*FS+24,4*FS+64)
        e.update_artifact_regions([{**event,'offset':e.times[-1]}])
        masked=e.live_spectra(False)
        captured=e.times[-1]
        self.assertEqual(masked['8']['channels'][1]['mask_end'],captured)
        self.assertTrue(e._spectrum_cache[2]['contact'][1]['clip_masked'])
        self.assertAlmostEqual(masked['8']['channels'][1]['bands'][2],50,places=5)
        feed(4*FS+64,4*FS+80)
        e.update_artifact_regions([{**event,'offset':e.times[-1]}])
        self.assertIs(masked,e.live_spectra(False))
        self.assertEqual(e._spectrum_cache[2]['artifact_regions'][0]['offset'],captured)
        x[4*FS+90,1]=1100
        feed(4*FS+80,4*FS+128)
        e.live_spectra(False)
        self.assertFalse(e._spectrum_cache[2]['contact'][1]['clip_masked'])

    def test_long_spectrum_window_retains_mask_after_annotation_expires(self):
        e=Engine()
        t=np.arange(30*FS)/FS
        x=np.tile((10*np.sin(2*np.pi*10*t))[:,None],(1,4))
        x[1024:1088,1]=400
        e.times.extend(t[:1089])
        e.update_artifact_regions([dict(label='probable blink',channels=['AF7'],kind='ocular',onset=4.,offset=4.25)])
        e.times.extend(t[1089:])
        e.raw.extend(x);e.spectral.extend(x)
        e.update_artifact_regions([])
        self.assertFalse(e.artifact_regions)
        result=e.live_spectra(False)
        self.assertAlmostEqual(result['30']['channels'][1]['bands'][2],50,places=5)
        self.assertGreater(result['30']['channels'][1]['excluded_seconds'],0)
        self.assertEqual(result['16']['channels'][1]['excluded_seconds'],0)
        e.switch_source('simulation')
        self.assertFalse(e.spectrum_regions)
        self.assertIsNone(e._spectrum_cache)
