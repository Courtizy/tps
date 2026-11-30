"""Paired intervals and the groups the What to change list uses."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src"))
from tps.L3_levers.paired import group, paired_interval, t95  # noqa: E402


# [L-3]
def test_interval_matches_a_hand_worked_t_interval():
    # mean 2, sample sd 1, n 4: half width = 3.182 * 1 / 2
    iv = paired_interval([1.0, 2.0, 3.0, 2.0])
    sd = (2 / 3) ** 0.5
    assert abs(iv["mean"] - 2.0) < 1e-12
    assert abs(iv["high"] - (2.0 + t95(3) * sd / 2)) < 1e-12


def test_identical_seeds_give_a_zero_width_interval():
    iv = paired_interval([0.0] * 6)
    assert iv["low"] == iv["high"] == 0.0
    assert group(iv) == "little"


# [L-4]
def test_groups_use_a_one_point_margin():
    assert group({"mean": 7.5, "low": 6.9, "high": 8.1}) == "helps"
    assert group({"mean": -1.1, "low": -1.4, "high": -0.7}) == "worse"
    assert group({"mean": 0.4, "low": -0.1, "high": 0.9}) == "little"
    assert group({"mean": -0.4, "low": -0.8, "high": -0.03}) == "little"   # detectable, but under a point
    assert group({"mean": 0.8, "low": 0.2, "high": 1.4}) == "more"          # can't yet rule out a real gain
    assert group({"mean": 3.0, "low": -2.0, "high": 8.0}) == "more"
