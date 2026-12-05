#!/usr/bin/env python3
"""Create an explicitly unreviewed visual worksheet from a paired audit report."""
import argparse
import html
import json
from pathlib import Path
from PIL import Image, ImageDraw


def evidence_path(root, name):
    path = (root / name).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError('Screenshot path must stay inside the evidence directory')
    return path


def build_board(report_path, output):
    report_path, output = Path(report_path), Path(output)
    report = json.loads(report_path.read_text())
    output.mkdir(parents=True, exist_ok=True)
    sections, review = [], {'status': 'NOT_RUN', 'scope': 'visual judgement is independent of numeric checks', 'samples': []}
    for index, sample in enumerate(report.get('samples', [])):
        if not sample.get('reference') or not sample.get('clone'):
            continue
        target = output / str(index)
        target.mkdir(exist_ok=True)
        originals = [Image.open(evidence_path(report_path.parent, sample[side]['screenshot'])).convert('RGB')
                     for side in ['reference', 'clone']]
        if originals[0].size != originals[1].size:
            raise ValueError('Visual pair dimensions differ; recapture rather than resize')
        # Display derivatives never replace raw evidence or feed numeric/pixel acceptance.
        for side, image in zip(['reference', 'clone'], originals):
            image.save(target / f'{side}.png')
        overlay = Image.blend(originals[0], originals[1], 0.5)
        overlay.save(target / 'overlay-50.png')
        overview = Image.new('RGB', (1280, 410), '#f0f0f0')
        draw = ImageDraw.Draw(overview)
        for i, image in enumerate(originals):
            thumb = image.copy()
            thumb.thumbnail((630, 370))
            overview.paste(thumb, (i * 640, 32))
            draw.text((i * 640 + 8, 8), ['REFERENCE', 'CLONE'][i], fill='black')
        overview.save(target / 'overview.png')
        crops = []
        annotations = [image.copy() for image in originals]
        crop_metadata = []
        ids = list(sample['reference']['landmarks'])
        for id in ids:
            elements = [sample[side]['landmarks'].get(id) for side in ['reference', 'clone']]
            if not all(e and e.get('visible') and e.get('count') == 1 for e in elements):
                continue
            boxes = []
            for i, (side, element) in enumerate(zip(['reference', 'clone'], elements)):
                scale = sample[side]['environment']['devicePixelRatio']
                r = element['rect']
                box = [r['x'] * scale, r['y'] * scale, (r['x'] + r['width']) * scale, (r['y'] + r['height']) * scale]
                boxes.append(box)
                d = ImageDraw.Draw(annotations[i])
                d.rectangle(box, outline='#ff0060', width=2)
                d.text((max(0, box[0]), max(0, box[1])), str(len(crops) + 1), fill='#ff0060')
            # Common union crop keeps displacement visible; no independent re-centering.
            box = (max(0, int(min(b[0] for b in boxes)) - 12), max(0, int(min(b[1] for b in boxes)) - 12),
                   min(originals[0].width, int(max(b[2] for b in boxes)) + 13),
                   min(originals[0].height, int(max(b[3] for b in boxes)) + 13))
            if box[2] <= box[0] or box[3] <= box[1]:
                continue
            number = len(crops) + 1
            pair = Image.new('RGB', ((box[2] - box[0]) * 2, box[3] - box[1] + 24), 'white')
            d = ImageDraw.Draw(pair)
            d.text((4, 4), f'{number}. {id} | reference / clone | 1:1 physical crop', fill='black')
            for i, image in enumerate(originals):
                pair.paste(image.crop(box), (i * (box[2] - box[0]), 24))
            file = f'crop-{number}.png'
            pair.save(target / file)
            crops.append(f'<p>{number}. {html.escape(id)}</p><img class="crop" src="{index}/{file}">')
            crop_metadata.append({'id': id, 'physicalCrop': box, 'file': f'{index}/{file}'})
            if len(crops) >= 12:
                break
        for side, image in zip(['reference', 'clone'], annotations):
            image.save(target / f'{side}-annotated.png')
        title = html.escape(str(sample.get('case')) + ' / ' + str(sample.get('state')))
        sections.append(f'<section><h2>{title}</h2><img class="overview" src="{index}/overview.png">'
                        f'<p>Overview is display-scaled. Raw frames and crops remain 1:1. Numeric status: {html.escape(sample["status"])}. Visual status: NOT_RUN.</p>'
                        f'<p><a href="{index}/reference-annotated.png">Reference landmarks</a> · <a href="{index}/clone-annotated.png">Clone landmarks</a></p>'
                        '<label>Overlay clone opacity <input type="range" min="0" max="100" value="50" '
                        'oninput="this.parentElement.nextElementSibling.lastElementChild.style.opacity=this.value/100"></label>'
                        f'<div class="overlay"><img src="{index}/reference.png"><img style="opacity:.5" src="{index}/clone.png"></div>'
                        '<details><summary>1:1 component crops</summary>' + ''.join(crops) + '</details></section>')
        review['samples'].append({'case': sample.get('case'), 'state': sample.get('state'), 'numericStatus': sample['status'],
                                  'visualStatus': 'NOT_RUN', 'reviewer': None, 'evidence': f'{index}/overview.png', 'crops': crop_metadata,
                                  'findings': [], 'checklist': dict.fromkeys(['hierarchy', 'backgroundLayers', 'density', 'typography', 'iconsAndAssets', 'interactionState'], 'NOT_RUN')})
    if not sections:
        raise ValueError('No paired screenshots available')
    review_path = output / 'visual-review.json'
    if not review_path.exists():
        review_path.write_text(json.dumps(review, ensure_ascii=False, indent=2))
    # Do not overwrite a review that someone has filled out.
    (output / 'index.html').write_text('<!doctype html><meta charset="utf-8"><title>Visual review worksheet</title>'
        '<style>body{font:16px system-ui;margin:24px}section{margin-bottom:48px}.overview{max-width:100%}.crop{max-width:none}.overlay{position:relative;width:min(100%,1200px)}.overlay img{width:100%;display:block}.overlay img+img{position:absolute;left:0;top:0}details{overflow:auto}label{display:block}</style>'
        '<h1>Visual review — NOT_RUN</h1><p>Look at overall hierarchy, background boundaries, density, typography, icons and state. Numbers are supporting evidence, not a visual verdict. Fill visual-review.json with observations, hypotheses and linked evidence.</p>'
        + ''.join(sections))
    return review


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report', required=True)
    parser.add_argument('--out', required=True)
    args = parser.parse_args()
    try:
        result = build_board(args.report, args.out)
        print(json.dumps({'status': 'GENERATED', 'visualReview': 'NOT_RUN', 'samples': len(result['samples'])}))
    except (ValueError, OSError, KeyError) as error:
        parser.error(str(error))
