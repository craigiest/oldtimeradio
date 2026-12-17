"""Turn Internet Archive item metadata into the radio player's catalog.

Used by tools/build-catalog. Standard library only (Python 3.8+).
"""

import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

SCHEMA_VERSION = 1
USER_AGENT = "oldtimeradio-catalog-builder/1 (static catalog script)"
MP3_FORMATS = ("VBR MP3", "64Kbps MP3", "128Kbps MP3", "MP3",
               "24Kbps MP3", "32Kbps MP3", "40Kbps MP3", "48Kbps MP3", "56Kbps MP3",
               "80Kbps MP3", "96Kbps MP3", "160Kbps MP3", "192Kbps MP3", "256Kbps MP3", "320Kbps MP3")

SMALL_WORDS = {
    "a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into",
    "nor", "of", "on", "or", "the", "to", "with",
}


# ---------------------------------------------------------------- fetching

def fetch_metadata(identifier, cache_dir=None, retries=3):
    """Return the parsed metadata JSON for one archive.org item."""
    if cache_dir:
        path = f"{cache_dir}/{identifier}.json"
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except FileNotFoundError:
            pass
    url = "https://archive.org/metadata/" + urllib.parse.quote(identifier)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    last = None
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = json.load(r)
            break
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            last = e
            time.sleep(2 * (attempt + 1))
    else:
        raise RuntimeError(f"{identifier}: could not fetch metadata ({last})")
    if cache_dir:
        with open(f"{cache_dir}/{identifier}.json", "w", encoding="utf-8") as f:
            json.dump(data, f)
    return data


def playable_files(meta):
    """One MP3 per recording: originals first, then the best derivative."""
    groups = {}
    for f in meta.get("files", []):
        name = f.get("name", "")
        if not name.lower().endswith(".mp3"):
            continue
        if f.get("format") not in MP3_FORMATS:
            continue
        stem = re.sub(r"(_(64|128|vbr)kb)?\.mp3$", "", name, flags=re.I).lower()
        rank = (0 if f.get("source") == "original" else 1,
                MP3_FORMATS.index(f.get("format")))
        if stem not in groups or rank < groups[stem][0]:
            groups[stem] = (rank, f)
    return [f for _, f in groups.values()]


def parse_length(value):
    """archive.org 'length' is seconds ("1740.04") or "MM:SS" / "H:MM:SS"."""
    if value in (None, ""):
        return None
    s = str(value)
    try:
        if ":" in s:
            secs = 0.0
            for part in s.split(":"):
                secs = secs * 60 + float(part)
            return int(round(secs))
        return int(round(float(s)))
    except ValueError:
        return None


# ---------------------------------------------------------------- titles

def norm(s):
    """Letters and digits only, lower case: for comparing spellings."""
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def strip_name_prefix(s, names):
    """Remove a leading show name, whatever its spacing or case.

    "TheLoneRanger41-..." and "The Lone Ranger 41-..." both lose the name.
    """
    for name in sorted(names, key=len, reverse=True):
        target = norm(name)
        i = 0
        matched = 0
        while i < len(s) and matched < len(target):
            c = s[i].lower()
            if c.isalnum():
                if c != target[matched]:
                    break
                matched += 1
            elif matched == 0 and not c.isspace():
                break
            i += 1
        if matched == len(target) and target:
            # The name must end at a word edge, a date, or a capital (camel case).
            nxt = s[i] if i < len(s) else " "
            if not nxt.isalpha() or nxt.isupper():
                return s[i:], True
    return s, False


DASHED_DATE = re.compile(r"(?<!\d)(\d\d|\dx|xx)-(\d\d|xx)-(\d\d|xx)", re.I)
# "[AFRTS]", "[Network]", "AFRS#46", "(AFRS #65)": recording notes; "[aka-The Racket]": another title.
BRACKET_NOTE = re.compile(r"\s*\[(FEN-?)?(AFRT?S|Network|EC)\]|\s+(AFRT?S)\s*#\s*\d+$|\s*\((AFRT?S)\s*#\s*\d+\)", re.I)
AKA = re.compile(r"\s*[\[(]\s*aka\b[\s\-:]*[^\])]*[\])]", re.I)
# Whistler notes glued with "ep": "Kaleidoscope_epAFRTS", "..._epEast_Coast_Broadcast".
EP_NOTE = re.compile(r"\s+ep(AFRT?S|East Coast Broadcast|[a-z]+ in opening)$")
# "1959-06-14", "1946-04-xx": a four-digit year (always 19xx in these shows).
LONG_DATE = re.compile(r"(?<!\d)19(\d\d)-(\d\d|xx)-(\d\d|xx)", re.I)
# "1934 09-20", "1934 09 20" (baseball broadcasts) and "48 07 23 0001" (My Favorite Husband).
SPACED_DATE = re.compile(r"(?<!\d)19(\d\d) (\d\d)[- ](\d\d)(?!\d)|^\s*(\d\d) (\d\d) (\d\d)(?= \d{4} )")
# Syndicated copies: "[HSG_Synd.#045] - The House that Jack Built [501002]".
LEAD_BRACKET = re.compile(r"^\s*-?\s*\[[^\]]*\]\s*-?\s*")
TAIL_BRACKET_DATE = re.compile(r"\s*\[(\d\d)(\d\d)(\d\d)\]\s*$")
COMPACT_DATE = re.compile(r"^[\s\-]*(\d\d)(\d\d|xx)(\d\d|xx)(?![\dx])", re.I)
NUMBER = re.compile(r"^[\s\-]*\(?\s*(?:[Ee][Pp]|#)?\s*(\d{1,4}|[xX]{2,4})\s*\)?(?=[\s\-]|[A-Z]|$)")
TECH_TAIL = re.compile(r"\s*\(\d+-\d+\)(.*)$")
# Recording-version notes: Armed Forces copies, station or network copies, file copies.
VERSION_WORDS = ("AFRS", "AFRTS", "SRI", "KECA", "Network", "EC")
VERSION_PAREN = re.compile(r"\s*\((" + "|".join(VERSION_WORDS) + r")\)", re.I)
VERSION_GLUED = re.compile(r"(?<=[A-Za-z])(afrs|afrts|sri|keca|network)$")
VERSION_SPACED = re.compile(r"[\s\-]+(AFRS|AFRTS|Copy)$", re.I)


def make_date(yy, mm, dd):
    """ISO date, possibly partial ("1939", "1939-07"); None if unusable."""
    if not yy.isdigit():
        return None
    year = 1900 + int(yy)
    if not mm.isdigit():
        return f"{year}"
    month = int(mm)
    if not 1 <= month <= 12:
        return None
    if not dd.isdigit():
        return f"{year}-{month:02d}"
    day = int(dd)
    if not 1 <= day <= 31:
        return None
    return f"{year}-{month:02d}-{day:02d}"


def split_camel(s):
    s = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", s)
    s = re.sub(r"(?<=[A-Za-z])(?=\d)", " ", s)
    s = re.sub(r"(?<=\d)(?=[A-Z])", " ", s)
    return s


def tidy(t):
    """Punctuation, spacing, part numbers and capitalisation."""
    t = re.sub(r"\s+", " ", t).strip(" -_.")
    # Recording notes that are not part of the title.
    t = re.sub(r"[\s(]*reused[\s_]+script\)?", "", t, flags=re.I)
    t = re.sub(r"\s*\(\s*\)", "", t)
    # "Guest - Benny Rubin", "Guest-BennyRubin", "Guest Lana Turner", "Guests Fred Allen & Kate Smith"
    t = re.sub(r"^(Guests?)\b\s*[-:]?\s*", r"\1: ", t)
    # Part numbers: "Pt 06", "Part 5 Of 12", "8 of 8", "Pt_01"
    t = re.sub(r"[\s\-,]*\b(?:Pt|Part)\.?\s*0*(\d+)(?:\s+of\s+\d+)?\s*$", r", Part \1", t, flags=re.I)
    t = re.sub(r"[\s\-,]+0*(\d+)\s+of\s+\d+\s*$", r", Part \1", t, flags=re.I)
    t = re.sub(r"[\s\-,]+0*(\d+)\s*/\s*\d+\s*$", r", Part \1", t)
    t = re.sub(r"\s+-\s*,", ",", t)
    t = re.sub(r"\s*-\s*$", "", t)
    # " - " for loose hyphens between words ("Clark Kent-Imprisoned" stays: it may be a name)
    t = re.sub(r"\s+-(?=\S)|(?<=\S)-\s+", " - ", t)
    t = re.sub(r"\s+", " ", t).strip()
    return small_words(t)


def small_words(t):
    """'The Black Pearl Of Osiris' -> 'The Black Pearl of Osiris'."""
    words = t.split(" ")
    out = []
    for i, w in enumerate(words):
        prev = words[i - 1] if i else ""
        starts_phrase = i == 0 or prev.endswith((":", "-", ",")) or prev == "-"
        is_last = i == len(words) - 1
        if not starts_phrase and w.lower() in SMALL_WORDS and w[:1].isupper() and (w[1:].islower() or (w == "A" and not is_last)):
            w = w.lower()
        out.append(w)
    return " ".join(out)


def parse_name(raw, names, camel=True):
    """Split a filename (or ID3 title) into date, number, title and notes."""
    s = re.sub(r"(\.mp3)+$", "", raw.strip(), flags=re.I).replace("_", " ")
    s, had_name = strip_name_prefix(s, names)
    info = {"date": None, "number": None, "title": "", "notes": [], "flags": [], "had_name": had_name}

    m = LONG_DATE.search(s) or SPACED_DATE.search(s) or DASHED_DATE.search(s) or COMPACT_DATE.search(s)
    before = ""
    if not m:
        tb = TAIL_BRACKET_DATE.search(s)
        if tb:
            info["date"] = make_date(*tb.groups())
            s = s[:tb.start()]
        lb = LEAD_BRACKET.match(s)
        if lb:
            s = s[lb.end():]
    if m:
        info["date"] = make_date(*[g for g in m.groups() if g is not None])
        before = s[:m.start()].strip(" -")
        s = s[m.end():]
        glued = re.match(r"(\d{4})(?=\d)", s) if m.re is not COMPACT_DATE else None
        n = None if glued else NUMBER.match(s)
        if glued:
            info["number"] = int(glued.group(1))
            s = s[4:]
        elif re.match(r"[xX]{2,4}(?=\d)", s):
            # Unknown number glued to a title that starts with a digit ("xxxx15thAnniversary").
            s = s[len(re.match(r"[xX]+", s).group(0)):]
            n = None
        if n:
            if n.group(1).isdigit():
                info["number"] = int(n.group(1))
            s = s[n.end():]
            # Lux marks some numbers with R: "211R_It_Happened_One_Night".
            if re.match(r"[Rr](?=\s)", s) and n.group(0)[-1:].isdigit():
                info["notes"].append("R")
                s = s[1:]

    if m and not had_name:
        # "391106 The Adventures of Sherlock Holmes - The Copper Beeches": the name after the date.
        rest, cut = strip_name_prefix(s.lstrip(" -"), names)
        if cut and re.match(r"\s*-", rest):
            s = rest
            info["had_name"] = True

    s = AKA.sub("", s)
    for b in BRACKET_NOTE.finditer(s):
        info["notes"].append((b.group(2) or b.group(3) or b.group(4)).upper())
    s = BRACKET_NOTE.sub("", s)
    s = re.sub(r"\s*\[Partial\]", " (partial)", s, flags=re.I)
    s = s.rstrip()
    e = EP_NOTE.search(s)
    if e:
        info["notes"].append(e.group(1).upper() if e.group(1).startswith("AF") else e.group(1))
        s = s[:e.start()].rstrip()
    for _ in range(2):
        v = VERSION_GLUED.search(s) or VERSION_SPACED.search(s)
        if v:
            info["notes"].append(v.group(1).upper())
            s = s[:v.start()].rstrip()
    for v in VERSION_PAREN.findall(s):
        info["notes"].append(v.upper())
    s = VERSION_PAREN.sub("", s)

    tail = TECH_TAIL.search(s)
    if tail:
        for word in re.findall(r"[A-Za-z]+", tail.group(1)):
            if word.upper() in ("AFRS", "EC"):
                info["notes"].append(word.upper())
            elif word.lower() == "rehearsal":
                info["notes"].append("rehearsal")
        s = s[:tail.start()]
    if re.search(r"\s*(?:ep)?rehearsal\s*$", s, re.I):
        s = re.sub(r"\s*(?:ep)?rehearsal\s*$", "", s, flags=re.I)
        info["notes"].append("rehearsal")

    t = s.strip(" -")
    if camel and " " not in t and re.search(r"[a-z][A-Z]", t):
        t = split_camel(t)
        info["flags"].append("camel-split")
    t = tidy(t)
    if "rehearsal" in info["notes"]:
        t += " (rehearsal)"
    if before:
        before = tidy(split_camel(before) if " " not in before else before)
        info["prefix"] = before
    info["title"] = t
    return info


PART = re.compile(r", Part \d+$")


def split_part(t):
    m = PART.search(t)
    return (t[:m.start()], m.group(0)) if m else (t, "")


def best_title(file_info, tag, names):
    """Choose between the filename's title and the ID3 title tag.

    Returns (title, source, disagreement). The tag usually keeps apostrophes
    and spacing that filenames lose, and sometimes words a filename dropped;
    the filename is trusted for part numbers.
    """
    ft = file_info["title"]
    if not tag or re.fullmatch(r"\s*track\s*\d*\s*", tag, re.I):
        return ft, "file", None
    tag_info = parse_name(tag, names, camel=False)
    tt = tag_info["title"]
    fcore, fpart = split_part(ft)
    tcore, tpart = split_part(tt)
    def unversion(x):
        return re.sub(r"(afrs|afrts|keca|network)", "", x).replace("versus", "vs")
    nf, nt = unversion(norm(fcore)), unversion(norm(tcore))
    if not nt or not nf:
        return ft, "file", None
    part = fpart or tpart
    if nt == nf and (not tpart or not fpart or tpart == fpart):
        return tcore + part, "tag", None
    if nt.startswith(nf) and (not tpart or not fpart or tpart == fpart):
        # Find where the filename's words end inside the tag.
        count = 0
        for i, c in enumerate(tcore):
            if c.isalnum():
                count += 1
                if count == len(nf):
                    rest = tcore[i + 1:].strip()
                    if rest.startswith("("):
                        # Tag adds a note such as "(Virginia Gregg)": drop it.
                        return tcore[: i + 1].rstrip(" -(,") + part, "tag", None
                    # The filename lost words ("A Mystery For" / "A Mystery for Superman").
                    return tcore + part, "tag", None
    if nf in nt or nt in nf:
        return ft, "file", None
    return ft, "file", tt


# Notes about the recording, not the story: "(Low Vol)", "(Starts at 34 sec)".
TAPE_NOTE = re.compile(r"\s*\((?:(?:low|high|top) vol(?:ume)?|starts at [^)]*|tape waver)\)", re.I)


def tag_title(tag, names):
    """The ID3 title tag as the title (sources.json "titles": "tag")."""
    t = parse_name(tag, names, camel=False)["title"]
    t = TAPE_NOTE.sub("", t).strip()
    t = re.sub(r"^\d{1,3}\s+(?=[A-Za-z])", "", t)  # "1 The Octopus Gang Active": chapter number
    if t:
        t = t[0].upper() + t[1:]
    m = re.match(r"\((Pilot|Audition)\)\s*(.+)$", t, re.I)
    if m:
        t = f"{m.group(2)} ({m.group(1).lower()})"
    return t


def has_glued_words(title):
    """'ADrugstore', 'MildMannered': words run together. Allows McKay, LeFevre."""
    for w in re.findall(r"[A-Za-z']+", title):
        if re.search(r"[a-z][A-Z]", w) and not re.fullmatch(r"(Mc|Mac|Le|De|La|Di|Van|O')[A-Z][a-z']+", w):
            return True
    return False


def is_odd(title):
    return (
        has_glued_words(title)
        or 
        len(norm(title)) < 3
        or re.search(r"\d{5,}", title) is not None
        or re.search(r"\bx{2,}\b", title, re.I) is not None
        or title.isupper()
    )


# ---------------------------------------------------------------- shows

def build_show(show, metas, overrides):
    """Return (episodes, review_rows) for one show.

    metas: {identifier: metadata JSON}. Raises ValueError if an identifier
    has no playable files.
    """
    names = show.get("names", [show["name"]])
    exclude = [e.lower() for e in show.get("exclude", [])]
    review = []
    candidates = []

    for identifier in show["identifiers"]:
        meta = metas[identifier]
        files = playable_files(meta)
        if not meta.get("files") or not files:
            raise ValueError(f"{identifier}: no playable MP3 files. Check the identifier on archive.org.")
        for f in files:
            fname = f["name"]
            key = f"{identifier}/{fname}"
            ov = overrides.get(key, {})

            def row(title, issue, date=None, number=None):
                review.append({
                    "show": show["id"], "identifier": identifier, "file": fname,
                    "title": title, "date": date or "", "number": "" if number is None else number,
                    "issue": issue,
                })

            if ov.get("exclude"):
                continue
            if any(e in fname.lower() for e in exclude):
                row("", "excluded: not an episode (pattern in sources.json)")
                continue

            info = parse_name(fname, names)
            title, source, other = best_title(info, f.get("title"), names)
            if show.get("titles") == "tag" and f.get("title") and tag_title(f["title"], names):
                title, source, other = tag_title(f["title"], names), "tag", None
            if f.get("title"):
                # Fill gaps in the filename from the tag (date, number, notes).
                tag_info = parse_name(f["title"], names, camel=False)
                if info["date"] is None:
                    info["date"] = tag_info["date"]
                if info["number"] is None:
                    info["number"] = tag_info["number"]
                for n in tag_info["notes"]:
                    if n not in info["notes"]:
                        info["notes"].append(n)
            issues = []
            if other is not None:
                issues.append(f"title tag says: {other}")
            elif "camel-split" in info["flags"] and source == "file":
                issues.append("words split by guesswork")
            if re.search(r"\((?:[^)]*\b(?:complete|sound|version|cut|edited|partial|repeat)\b[^)]*)\)", title, re.I):
                issues.append("title has a recording note")
            if info.get("prefix"):
                title = f"{title} ({info['prefix']})"
                issues.append(f"extra text before the date: {info['prefix']}")
            if show.get("sort", "date") == "date" and not info["date"]:
                issues.append("no air date")
            if show.get("sort") == "number" and info["number"] is None:
                issues.append("no episode number")
            if is_odd(title):
                issues.append("title looks wrong")
            secs = parse_length(f.get("length"))
            if not secs:
                # Some MP3s carry no length; a derivative of the same recording does.
                stem = fname.rsplit(".", 1)[0]
                for g in meta.get("files", []):
                    if g.get("name", "").rsplit(".", 1)[0] == stem and parse_length(g.get("length")):
                        secs = parse_length(g.get("length"))
                        break
            if secs is not None and secs < 300:
                issues.append(f"very short ({secs // 60} min {secs % 60} s): may not be an episode")

            ep = {
                "identifier": identifier,
                "file": fname,
                "title": title,
                "date": info["date"],
                "number": info["number"],
                "duration": secs,
                "size": int(f["size"]) if str(f.get("size", "")).isdigit() else None,
                "_notes": info["notes"],
            }
            for k in ("title", "date", "number"):
                if k in ov:
                    ep[k] = ov[k]
            if ov:
                issues = []  # a person has looked at this one
            ep["_issues"] = issues
            candidates.append(ep)

    # "addOnly": items that only fill gaps. A file from one of them is kept
    # only when it has a full date and no other item has a broadcast that day.
    add_only = set(show.get("addOnly", []))
    if add_only:
        have = {c["date"] for c in candidates if c["identifier"] not in add_only and c["date"] and len(c["date"]) == 10}
        candidates = [c for c in candidates if c["identifier"] not in add_only
                      or (c["date"] and len(c["date"]) == 10 and c["date"] not in have)]
    episodes = dedupe(candidates, review, show["id"])
    episodes.sort(key=sort_key(show.get("sort", "date")))
    for ep in episodes:
        for issue in ep.pop("_issues"):
            review.append({
                "show": show["id"], "identifier": ep["identifier"], "file": ep["file"],
                "title": ep["title"], "date": ep["date"] or "",
                "number": "" if ep["number"] is None else ep["number"], "issue": issue,
            })
        ep.pop("_notes", None)
    return episodes, review


def core_title(t):
    """Title without notes in parentheses, for spotting the same broadcast."""
    return norm(re.sub(r"\([^)]*\)", "", t))


def dedupe(eps, review, show_id):
    """Drop second copies of one broadcast.

    Two files are one broadcast when they share a full air date and either
    the episode number or the title; without a full date, when they share
    both number and title (or the title, if neither has a number).
    """
    parent = list(range(len(eps)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def compatible(a, b):
        """Same story? Titles share most of their start (parts and notes ignored)."""
        x = core_title(split_part(a["title"])[0])
        y = core_title(split_part(b["title"])[0])
        if not x or not y:
            return True
        common = 0
        for c1, c2 in zip(x, y):
            if c1 != c2:
                break
            common += 1
        return common >= 0.5 * min(len(x), len(y))

    index = {}
    for i, ep in enumerate(eps):
        keys = []
        ct = core_title(ep["title"])
        if ep["date"] and len(ep["date"]) == 10:
            keys.append(("dt", ep["date"], ct))
            if ep["number"] is not None:
                keys.append(("dn", ep["date"], ep["number"]))
        else:
            keys.append(("nt", ep["number"], ct))
        for k in keys:
            for j in index.get(k, []):
                if k[0] != "dn" or compatible(ep, eps[j]):
                    parent[find(i)] = find(j)
            index.setdefault(k, []).append(i)

    groups = {}
    for i, ep in enumerate(eps):
        groups.setdefault(find(i), []).append(ep)

    def quality(ep):
        penalty = len(ep["_notes"])  # AFRS, SRI, Copy, rehearsal copies lose
        return (penalty, -(ep["duration"] or 0), -(ep["size"] or 0), ep["file"])

    keep = []
    for group in groups.values():
        group.sort(key=quality)
        keep.append(group[0])
        for dup in group[1:]:
            review.append({
                "show": show_id, "identifier": dup["identifier"], "file": dup["file"],
                "title": dup["title"], "date": dup["date"] or "",
                "number": "" if dup["number"] is None else dup["number"],
                "issue": f"duplicate dropped; kept {group[0]['identifier']}/{group[0]['file']}",
            })
    return keep


def sort_key(mode):
    if mode == "number":
        return lambda e: (e["number"] is None, e["number"] or 0, e["date"] or "", e["file"])
    return lambda e: (e["date"] is None, e["date"] or "", e["number"] if e["number"] is not None else 99999, e["file"])


# ---------------------------------------------------------------- output

def episode_json(ep):
    out = {k: ep[k] for k in ("identifier", "file", "title", "date", "number", "duration", "size") if ep.get(k) is not None}
    return json.dumps(out, ensure_ascii=False)


def show_file_text(show_id, episodes):
    lines = ",\n".join("    " + episode_json(e) for e in episodes)
    return (
        "{\n"
        f'  "schemaVersion": {SCHEMA_VERSION},\n'
        f'  "show": {json.dumps(show_id)},\n'
        '  "episodes": [\n'
        f"{lines}\n"
        "  ]\n"
        "}\n"
    )
