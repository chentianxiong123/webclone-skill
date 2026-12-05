import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from PIL import Image, ImageDraw

module_spec = importlib.util.spec_from_file_location('visual_board', Path(__file__).with_name('visual_board.py'))
board = importlib.util.module_from_spec(module_spec)
module_spec.loader.exec_module(board)


class VisualBoardTest(unittest.TestCase):
    def fixture(self, root):
        sample = {'case': 'wide', 'state': 'top', 'status': 'PASS'}
        for side, x, color in [('reference', 10, 'red'), ('clone', 14, 'blue')]:
            image = Image.new('RGB', (100, 100), 'white')
            ImageDraw.Draw(image).rectangle((x, 20, x + 19, 39), fill=color)
            image.save(root / f'{side}.png')
            sample[side] = {'screenshot': f'{side}.png', 'environment': {'devicePixelRatio': 1},
                            'landmarks': {'card': {'count': 1, 'visible': True,
                            'rect': {'x': x, 'y': 20, 'width': 20, 'height': 20}}}}
        path = root / 'report.json'
        path.write_text(json.dumps({'samples': [sample]}))
        return path

    def test_board_keeps_crop_displacement_and_never_auto_approves_vision(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            report = self.fixture(root)
            review = board.build_board(report, root / 'visual')
            self.assertEqual(review['status'], 'NOT_RUN')
            self.assertEqual(review['samples'][0]['numericStatus'], 'PASS')
            self.assertEqual(review['samples'][0]['visualStatus'], 'NOT_RUN')
            crop = review['samples'][0]['crops'][0]
            self.assertEqual(tuple(crop['physicalCrop']), (0, 8, 47, 53))
            image = Image.open(root / 'visual' / crop['file'])
            self.assertEqual(image.getpixel((10, 36)), (255, 0, 0))
            self.assertEqual(image.getpixel((47 + 10, 36)), (255, 255, 255))
            self.assertEqual(image.getpixel((47 + 14, 36)), (0, 0, 255))
            original = Image.open(root / 'reference.png')
            copied = Image.open(root / 'visual' / '0' / 'reference.png')
            self.assertEqual(original.tobytes(), copied.tobytes())

    def test_existing_review_is_preserved(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder); report = self.fixture(root)
            board.build_board(report, root / 'visual')
            review = root / 'visual' / 'visual-review.json'
            review.write_text('{"reviewer":"human","status":"FAIL"}')
            board.build_board(report, root / 'visual')
            self.assertEqual(json.loads(review.read_text())['reviewer'], 'human')

    def test_wrong_dimensions_and_missing_pairs_are_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder); report = self.fixture(root)
            Image.new('RGB', (101, 100)).save(root / 'clone.png')
            with self.assertRaisesRegex(ValueError, 'dimensions differ'):
                board.build_board(report, root / 'visual')
            report.write_text('{"samples":[]}')
            with self.assertRaisesRegex(ValueError, 'No paired screenshots'):
                board.build_board(report, root / 'visual2')

    def test_path_escape_is_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(ValueError, 'must stay inside'):
                board.evidence_path(Path(folder), '../secret.png')


if __name__ == '__main__':
    unittest.main()
