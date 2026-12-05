import importlib.util
from pathlib import Path
import tempfile
import unittest
import subprocess
import sys
from PIL import Image

module_spec = importlib.util.spec_from_file_location('pixel_diff', Path(__file__).parents[1] / 'python' / 'pixel-diff.py')
diff = importlib.util.module_from_spec(module_spec)
module_spec.loader.exec_module(diff)


class PixelEvidenceTest(unittest.TestCase):
    def test_identical_is_100_not_300_including_tiny_images(self):
        with tempfile.TemporaryDirectory() as folder:
            a = str(Path(folder) / 'a.png')
            Image.new('RGB', (2, 2), 'white').save(a)
            result = diff.compare_files(a, a)
            self.assertEqual(result['match_percent'], 100)
            self.assertEqual(result['pixel_diff_percent'], 0)

    def test_dimension_mismatch_is_invalid(self):
        with tempfile.TemporaryDirectory() as folder:
            a, b = [str(Path(folder) / n) for n in ['a.png', 'b.png']]
            Image.new('RGB', (20, 20)).save(a)
            Image.new('RGB', (21, 20)).save(b)
            with self.assertRaisesRegex(ValueError, 'dimensions differ'):
                diff.compare_files(a, b)

    def test_missing_extra_and_empty_directories_are_not_success(self):
        with tempfile.TemporaryDirectory() as folder:
            a, b = [Path(folder) / n for n in ['a', 'b']]
            a.mkdir(); b.mkdir()
            with self.assertRaisesRegex(ValueError, 'No reference images'):
                diff.compare_directories(a, b)
            Image.new('RGB', (10, 10)).save(a / 'missing.png')
            Image.new('RGB', (10, 10)).save(b / 'extra.png')
            results, summary = diff.compare_directories(a, b)
            self.assertEqual(summary['failed'], 2)
            self.assertEqual(results['missing.png']['status'], 'MISSING')
            self.assertEqual(results['extra.png']['status'], 'EXTRA')

    def test_directory_average_cannot_hide_one_missing_component(self):
        with tempfile.TemporaryDirectory() as folder:
            a, b = [Path(folder) / n for n in ['a', 'b']]
            a.mkdir(); b.mkdir()
            for i in range(20):
                Image.new('RGB', (10, 10), 'white').save(a / f'{i}.png')
                if i:
                    Image.new('RGB', (10, 10), 'white').save(b / f'{i}.png')
            result = subprocess.run([sys.executable, diff.__file__, str(a), str(b)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 2, result.stdout)


if __name__ == '__main__':
    unittest.main()
