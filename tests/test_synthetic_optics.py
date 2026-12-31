import threading
import unittest
from unittest.mock import patch
import numpy as np
from engine import Engine, dumps


class SyntheticOpticsTests(unittest.TestCase):
    def setUp(self):
        self.engine = Engine.__new__(Engine)
        self.engine.lock = threading.RLock()
        self.engine.source = 'simulation'
        self.engine.athena = self.engine.demo_optics = None

    def preview(self, endpoint='monitor', **body):
        value = self.engine.optical_preview('optics/'+endpoint, {'source':'simulation', **body})
        dumps(value)
        return value

    def test_incremental_and_source_isolation(self):
        with patch('engine.time.time',return_value=1000.) as clock:
            raw = self.preview('display')
            self.assertEqual(len(raw[0]),17)
            self.assertTrue(np.all(np.diff(np.array(raw)[:,0])==1/64))
            clock.return_value += .25
            more = self.preview('display',after=raw[-1][0])
            self.assertEqual(len(more),16)
            self.assertEqual(more[0][0],raw[-1][0]+1/64)
        self.assertIsNone(self.engine.athena)
        self.assertEqual(self.engine.optical_preview('optics/display',{'source':'live'}),[])
        self.engine.source='live'
        self.assertEqual(self.preview('display'),[])
        self.assertIsNone(self.preview(stage='activation'))

    def test_all_views_immediately_available(self):
        for stage in ['activation','tissue','cortical']:
            result=self.preview(stage=stage)
            for side in result['sides']:
                values=np.array(side['samples'])
                self.assertTrue(values[:,1].all())
                self.assertGreater(np.ptp(values[:,2]),.01)
                if stage=='activation':
                    self.assertAlmostEqual(result['end']-values[-1,0],6,delta=.4)
                else:
                    np.testing.assert_allclose(values[:,2]+values[:,3],values[:,4])
            if stage!='activation':
                for side in self.preview(stage=stage,limit=32)['sides']:
                    self.assertEqual(len(side['power']['values']),3)
        density=self.preview('spectrum',limit=32)
        self.assertEqual(len(density['power']),16)
        self.assertTrue(all(density['count']))

    def test_selected_window_controls_density_and_both_hemoglobin_stages(self):
        with patch('engine.time.time',return_value=1000.):
            for seconds in (2,4,8,16,30):
                density=self.preview('spectrum',limit=3,spectrum_seconds=seconds)
                self.assertEqual(density['hz'],1/(15 if seconds==30 else seconds))
                self.assertEqual(density['segments'],3 if seconds==30 else 1)
                for stage in ('tissue','cortical'):
                    view=self.preview(stage=stage,limit=3,spectrum_seconds=seconds)
                    for side in view['sides']:
                        self.assertEqual(side['power']['hz'],density['hz'])
            self.engine.demo_optics.motion_times=[990.]
            for seconds in (8,16):
                view=self.preview(stage='cortical',limit=3,spectrum_seconds=seconds)
                self.assertFalse(view['sides'][0]['poor'])  # motion alone is insufficient
