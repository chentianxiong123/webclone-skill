"""Independent, fixture-specific check for a rightward slide without reversal."""
import json
import sys

with open(sys.argv[1], encoding="utf-8") as recording:
    frames = json.load(recording)["frames"]
xs = [frame["rect"]["x"] for frame in frames]
print(json.dumps({
    "movedRight": xs[-1] > xs[0] + 1,
    "reversals": sum(b < a - 1 for a, b in zip(xs, xs[1:])),
}))
