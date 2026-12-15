"""Tests for catalog_lib. Run: python3 -m unittest discover tools"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import catalog_lib as lib  # noqa: E402


def title_of(filename, names, tag=None):
    info = lib.parse_name(filename, names)
    return lib.best_title(info, tag, names)[0], info


class ParseNames(unittest.TestCase):
    def test_spaced_with_number_in_parentheses(self):
        t, info = title_of("Gunsmoke 52-05-03 (002) Ben Thompson (act 1).mp3", ["Gunsmoke"])
        self.assertEqual(t, "Ben Thompson (act 1)")
        self.assertEqual(info["date"], "1952-05-03")
        self.assertEqual(info["number"], 2)

    def test_tag_note_dropped_and_apostrophe_kept(self):
        t, _ = title_of("Gunsmoke 60-02-21 (411) Mr and Mrs Amber.mp3", ["Gunsmoke"],
                        "Mr and Mrs Amber (Virginia Gregg)(reused script)")
        self.assertEqual(t, "Mr and Mrs Amber")
        t, _ = title_of("Gunsmoke_58-11-02_343_Old_Mans_Gold.MP3", ["Gunsmoke"], "Old Man's Gold")
        self.assertEqual(t, "Old Man's Gold")

    def test_compact_date_and_technical_tail(self):
        t, info = title_of("Suspense 590830 817 A Matter of Execution (64-44) 9936  19m49s AFRS.mp3", ["Suspense"])
        self.assertEqual(t, "A Matter of Execution")
        self.assertEqual(info["date"], "1959-08-30")
        self.assertEqual(info["number"], 817)
        self.assertIn("AFRS", info["notes"])

    def test_four_digit_year(self):
        t, info = title_of("Have Gun—Will Travel 1959-11-01 (050) Wedding Day.mp3", ["Have Gun—Will Travel"])
        self.assertEqual((t, info["date"], info["number"]), ("Wedding Day", "1959-11-01", 50))
        t, info = title_of("1954-01-17 Ep 18 The Silver Buckle.mp3", ["The Six Shooter"])
        self.assertEqual((t, info["date"], info["number"]), ("The Silver Buckle", "1954-01-17", 18))

    def test_partial_decade(self):
        t, info = title_of("Inner Sanctum  5x-xx-xx The Judas Clock.mp3", ["Inner Sanctum"])
        self.assertEqual((t, info["date"]), ("The Judas Clock", None))

    def test_syndicated_bracket_date(self):
        t, info = title_of("LGDI - [HSG_Synd.#045] - The House that Jack Built [501002].mp3", ["LGDI"])
        self.assertEqual((t, info["date"]), ("The House that Jack Built", "1950-10-02"))

    def test_bracket_and_glued_notes(self):
        t, info = title_of("YTJD 1958-04-06 581 The Brisbane Fraud Matter [AFRTS].mp3", ["YTJD"])
        self.assertEqual(t, "The Brisbane Fraud Matter")
        self.assertIn("AFRTS", info["notes"])
        t, _ = title_of("Dragnet_54-01-05_230_Big_Smart_Guy_AFRS#46.mp3", ["Dragnet"])
        self.assertEqual(t, "Big Smart Guy")
        t, _ = title_of("Whistler_46-08-21_epxxx_Broken_Chain_epEast_Coast_Broadcast.mp3", ["Whistler"])
        self.assertEqual(t, "Broken Chain")
        t, _ = title_of("LGDI 48-06-28 (094) Mr. Korawski - American [aka-The Racket].mp3", ["LGDI"])
        self.assertEqual(t, "Mr. Korawski - American")

    def test_lux_r_mark_and_afrs_number(self):
        t, info = title_of("Lux_Radio_Theatre_39-03-20_211R_It_Happened_One_Night.mp3", ["Lux Radio Theatre"])
        self.assertEqual((t, info["number"]), ("It Happened One Night", 211))
        t, _ = title_of("Our Miss Brooks 1952-11-16 (184) Walter Gets Expelled (AFRS #120).mp3", ["Our Miss Brooks"])
        self.assertEqual(t, "Walter Gets Expelled")
        t, _ = title_of("JB 1938-03-27 Guests Fred Allen & Kate Smith (West).mp3", ["JB"])
        self.assertEqual(t, "Guests: Fred Allen & Kate Smith (West)")

    def test_camel_case_with_glued_number(self):
        t, info = title_of("TheLoneRanger45-05-0919195000Reward.mp3", ["The Lone Ranger"],
                           "The Lone Ranger 45-05-09 (1919) $5000 Reward")
        self.assertEqual(t, "$5000 Reward")
        self.assertEqual(info["number"], 1919)

    def test_camel_case_without_tag(self):
        t, info = title_of("AbbottAndCostello44-10-19LouGoesToJail.mp3", ["Abbott and Costello"])
        self.assertEqual(t, "Lou Goes to Jail")
        self.assertIn("camel-split", info["flags"])

    def test_glued_version_suffix(self):
        t, info = title_of("TheLoneRanger43-09-011656LogansLegacyafrs.mp3", ["The Lone Ranger"],
                           "The Lone Ranger 43-09-01 (1656) Logan's Legacy")
        self.assertEqual(t, "Logan's Legacy")
        self.assertIn("AFRS", info["notes"])

    def test_unknown_number_before_digit_title(self):
        t, _ = title_of("TheLoneRanger48-06-30xxxx15thAnniversarykeca.mp3", ["The Lone Ranger"],
                        "The Lone Ranger 48-06-30 (XXXX) 15th Anniversary (KECA)")
        self.assertEqual(t, "15th Anniversary")

    def test_unknown_date(self):
        t, info = title_of("Ranger_Bill_xx-xx-xx_ep011_The_Loudmouth.mp3", ["Ranger Bill"])
        self.assertEqual(t, "The Loudmouth")
        self.assertIsNone(info["date"])
        self.assertEqual(info["number"], 11)

    def test_year_only_date(self):
        _, info = title_of("39xxxx_0000_The_Shark_-_Audition_Pt_01.mp3", ["Superman"])
        self.assertEqual(info["date"], "1939")

    def test_parts(self):
        for name, want in [
            ("400719_0069_Happyland_Amusement_Park_Pt_06.mp3", "Happyland Amusement Park, Part 6"),
            ("450216_641_The_Space_Shell_Part_5_Of_12.mp3", "The Space Shell, Part 5"),
            ("420225_0320_The_Ghost_Car_8_of_8.mp3", "The Ghost Car, Part 8"),
        ]:
            self.assertEqual(title_of(name, ["Superman"])[0], want)

    def test_tag_restores_dropped_words(self):
        t, _ = title_of("420227_0321_A_Mystery_For_Pt_04.mp3", ["Superman"], "A Mystery for Superman, Part 4")
        self.assertEqual(t, "A Mystery for Superman, Part 4")

    def test_small_words(self):
        self.assertEqual(lib.tidy("The Black Pearl Of Osiris"), "The Black Pearl of Osiris")
        self.assertEqual(lib.tidy("Hired By A Drugstore"), "Hired by a Drugstore")

    def test_track_tag_ignored(self):
        t, _ = title_of("480114-1658_Dead_Mans_Secret.mp3", ["Superman"], "Track 2")
        self.assertEqual(t, "Dead Mans Secret")


def ep(file, title, date, number, duration=1800, notes=()):
    return {"identifier": "x", "file": file, "title": title, "date": date, "number": number,
            "duration": duration, "size": 1, "_notes": list(notes)}


class Dedupe(unittest.TestCase):
    def test_same_date_and_title_keeps_original_over_afrs(self):
        review = []
        kept = lib.dedupe([ep("a", "Logan's Legacy", "1943-09-01", 1656, notes=["AFRS"]),
                           ep("b", "Logan's Legacy", "1943-09-01", 1656)], review, "s")
        self.assertEqual([e["file"] for e in kept], ["b"])
        self.assertEqual(len(review), 1)

    def test_same_date_and_number_different_story_kept(self):
        kept = lib.dedupe([ep("a", "Fire in the Sterling Building", "1940-03-04", 10),
                           ep("b", "North Star Mine Swindle, Part 1", "1940-03-04", 10)], [], "s")
        self.assertEqual(len(kept), 2)

    def test_parts_without_date_are_not_duplicates(self):
        kept = lib.dedupe([ep("a", "The Shark - Audition, Part 1", "1939", 0),
                           ep("b", "The Shark - Audition, Part 2", "1939", 0)], [], "s")
        self.assertEqual(len(kept), 2)

    def test_reused_script_on_another_date_kept(self):
        kept = lib.dedupe([ep("a", "Cain", "1952-10-03", 24), ep("b", "Cain", "1953-02-07", 37)], [], "s")
        self.assertEqual(len(kept), 2)


class Files(unittest.TestCase):
    def test_no_playable_files_fails(self):
        show = {"id": "x", "name": "X", "identifiers": ["empty_item"]}
        with self.assertRaises(ValueError):
            lib.build_show(show, {"empty_item": {}}, {})

    def test_skips_non_mp3_and_prefers_original(self):
        meta = {"files": [
            {"name": "a.mp3", "format": "VBR MP3", "source": "original"},
            {"name": "a_64kb.mp3", "format": "64Kbps MP3", "source": "derivative"},
            {"name": "a.ogg", "format": "Ogg Vorbis", "source": "derivative"},
            {"name": "a.pdf", "format": "Text PDF", "source": "original"},
        ]}
        files = lib.playable_files(meta)
        self.assertEqual([f["name"] for f in files], ["a.mp3"])

    def test_length_formats(self):
        self.assertEqual(lib.parse_length("1740.04"), 1740)
        self.assertEqual(lib.parse_length("29:37"), 1777)
        self.assertEqual(lib.parse_length("1:00:02"), 3602)



class SpacedDates(unittest.TestCase):
    def test_year_space_month_dash_day(self):
        i = lib.parse_name("1934 09-20 Yankees at Tigers.mp3", ["Baseball"])
        self.assertEqual(i["date"], "1934-09-20")
        self.assertEqual(i["title"], "Yankees at Tigers")

    def test_all_spaces(self):
        i = lib.parse_name("1950 04 22 - Giants at Dodgers.mp3", ["Baseball"])
        self.assertEqual(i["date"], "1950-04-22")
        self.assertEqual(i["title"], "Giants at Dodgers")


class AddOnly(unittest.TestCase):
    def test_gap_filler_keeps_only_new_days(self):
        def meta(*names):
            return {"files": [{"name": n, "source": "original", "format": "VBR MP3", "size": "1000", "length": "3600"} for n in names]}
        show = {"id": "b", "name": "Baseball", "sort": "date", "identifiers": ["a", "v"], "addOnly": ["v"]}
        metas = {"a": meta("1934 09-20 Yankees at Tigers.mp3"),
                 "v": meta("1934 09 20 NY Yankees vs Detroit Tigers.mp3", "1944 10 07 Cardinals vs Browns.mp3",
                          "1967 World Series Game 1.mp3")}
        eps, _ = lib.build_show(show, metas, {})
        self.assertEqual([(e["identifier"], e["date"]) for e in eps], [("a", "1934-09-20"), ("v", "1944-10-07")])

if __name__ == "__main__":
    unittest.main()
