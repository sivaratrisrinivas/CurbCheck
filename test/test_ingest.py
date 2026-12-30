"""python3 test/test_ingest.py"""
import pathlib, sys, unittest
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "ingest"))
import ingest as I


def line(odi, comp, received, text="IT BROKE", miles="0", kind="V", year="2013"):
    f = [""] * 51
    f[I.ODINO], f[I.MAKE], f[I.MODEL], f[I.YEAR], f[I.COMP], f[I.RECEIVED], f[I.TEXT], f[I.MILES], f[I.TYPE] = str(odi), "BMW", "328I", year, comp, received, text, miles, kind
    return f


class Collect(unittest.TestCase):
    data = [line(1, "ENGINE", "20200101"), line(1, "BRAKES", "20200101"), line(1, "ENGINE", "20200101"), line(2, "ENGINE", "20210101", miles="82000"),
            line(3, "ENGINE", "20220101"), line(4, "ENGINE", "20260101"), line(5, "ENGINE", "20210601", year="9999")]

    def get(self, **k):
        return I.collect(lambda: iter(self.data), **{"limit": 10, "until": "20251231", **k})

    def test_one_row_per_owner(self):
        got = {r[0]: r for r in self.get()}
        self.assertEqual(got[1][4], "ENGINE | BRAKES")
        self.assertIsNone(got[1][5])
        self.assertEqual(got[2][5], 82000)

    def test_most_recent_within_the_pinned_date(self):
        self.assertEqual([r[0] for r in self.get(limit=2)], [3, 2])

    def test_resuming_skips_what_is_loaded_and_adds_nothing_older(self):
        self.assertEqual([r[0] for r in self.get(limit=2, have={3})], [2])

    def test_private_details_are_removed(self):
        self.assertEqual(I.clean("CALL 555-123-4567 OR A.B@X.COM VIN WBA3A5C50DF123456"), "CALL [phone] OR [email] VIN [vin]")

    def test_exact_vector_and_its_signs_agree(self):
        v = I.vector([1e-9, -1e-9, 1, -1] * 64)
        self.assertEqual([float(f"{x:.5f}") > 0 for x in v], [x > 0 for x in v])


if __name__ == "__main__":
    unittest.main()
