from collections import deque
from types import SimpleNamespace
import unittest
from engine import Engine


class PreviewTests(unittest.TestCase):
    def setUp(self):
        times = [100+i/256 for i in range(3000)]
        self.source = SimpleNamespace(times=deque(times),raw=deque([[i]*4 for i in range(len(times))]),
            spectral=deque([[-i]*4 for i in range(len(times))]))

    def test_cursor_and_recovery(self):
        full=Engine.display_samples(self.source)
        self.assertGreaterEqual(full['times'][-1]-full['times'][0],8.4)
        stamp=full['times'][-26]
        update=Engine.display_samples(self.source,stamp)
        self.assertEqual(update['after'],stamp)
        for key in ('times','values','notched'):
            self.assertEqual(update[key],full[key][-25:])
            self.assertEqual(Engine.display_samples(self.source,full['times'][-1])[key],[])
        for expired in [0,101,stamp+.0005,stamp+500,None]:
            self.assertEqual(Engine.display_samples(self.source,expired),full)

    def test_gap_is_preserved(self):
        stamp=self.source.times[-1]
        self.source.times.append(stamp+1)
        self.source.raw.append([1]*4)
        self.source.spectral.append([2]*4)
        update=Engine.display_samples(self.source,stamp)
        self.assertEqual(update['times'],[stamp+1])
        self.assertEqual(update['values'],[[1]*4])
        self.assertEqual(update['notched'],[[2]*4])
