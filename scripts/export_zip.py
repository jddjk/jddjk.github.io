"""Stage the article and its local dependencies, optionally writing a ZIP."""
import argparse
import posixpath
import re
import shutil
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from urllib.parse import unquote, urlsplit
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
ARTICLE = PurePosixPath("posts/distribution-shift")
ENTRY = ARTICLE / "index.html"
SITE_LINKS = {
    "../../index.html": PurePosixPath("index.html"),
    "../../cv.html": PurePosixPath("cv.html"),
    "../../blog/index.html": PurePosixPath("blog/index.html"),
}
PRIVATE = ROOT / "submission_private"
DESTINATION = PRIVATE / "export_source"
ARCHIVE = PRIVATE / "export_source.zip"
NOTE = """Distribution Shift

From this directory, run:

    python -m http.server 8000

Open http://localhost:8000/posts/distribution-shift/ in your browser.
Use HTTP so the browser can load the JavaScript modules.

The Canvas demo and formula text work offline. Google Fonts and KaTeX
typesetting require an internet connection. System fonts are used offline.
"""

CSS_URL = re.compile(r"""url\(\s*(['"]?)(.*?)\1\s*\)|@import\s+(['"])(.*?)\3""", re.I)
JS_IMPORT = re.compile(
    r"""(?:\b(?:import|export)\s+[^;"']*?\bfrom\s*|\bimport\s*(?:\(\s*)?)(['"])(.*?)\1"""
)


class HtmlLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "base":
            raise ValueError("Article HTML must resolve URLs relative to its own location.")
        if "srcset" in attrs or "style" in attrs:
            raise ValueError("Use a stylesheet or individual src URLs for article assets.")
        for name in ("href", "src", "poster", "data"):
            if name in attrs and (name != "data" or tag == "object"):
                site_link = tag == "a" and name == "href" and "data-site-link" in attrs
                self.urls.append((attrs[name], site_link))

    handle_startendtag = handle_starttag


def references(path, source):
    if path.suffix == ".html":
        parser = HtmlLinks()
        parser.feed(source)
        parser.close()
        return parser.urls
    if path.suffix == ".css":
        source = re.sub(r"/\*.*?\*/", "", source, flags=re.S)
        return [(match[1] or match[3], False) for match in CSS_URL.findall(source)]
    return [(match[1], False) for match in JS_IMPORT.findall(source)]


def exact_file(root, relative):
    current = root
    for part in relative.parts:
        if not current.is_dir():
            raise ValueError(f"Missing local dependency: {relative}")
        entry = next((item for item in current.iterdir() if item.name == part), None)
        if entry is None or entry.is_symlink() or entry.is_junction():
            raise ValueError(f"Missing, case-mismatched, or linked path: {relative}")
        current = entry
    if not current.is_file():
        raise ValueError(f"Expected a file: {relative}")
    return current


def resolve_reference(owner, url):
    parsed = urlsplit(url)
    if parsed.scheme in {"https", "http", "data", "mailto", "tel"}:
        return None
    path = unquote(parsed.path)
    if parsed.scheme or parsed.netloc or path.startswith("/") or "\\" in path:
        raise ValueError(f"{owner}: use a relative local URL, found {url!r}")
    if not path:
        return None
    if owner.suffix == ".js" and not path.startswith(("./", "../")):
        raise ValueError(f"{owner}: use a relative module specifier, found {url!r}")
    target = PurePosixPath(posixpath.normpath((owner.parent / path).as_posix()))
    if path.endswith("/"):
        target /= "index.html"
    if not (target.is_relative_to(ARTICLE) or target.is_relative_to("assets")):
        raise ValueError(f"{owner}: URL leaves the article and shared assets: {url!r}")
    return target


def dependencies(root, entries):
    pending = list(entries)
    found = set()
    while pending:
        relative = pending.pop()
        if relative in found:
            continue
        source = exact_file(root, relative)
        found.add(relative)
        if relative.suffix in {".html", ".css", ".js"}:
            for url, site_link in references(relative, source.read_text(encoding="utf-8")):
                if site_link and relative == ENTRY and url in SITE_LINKS:
                    if root == ROOT:
                        exact_file(root, SITE_LINKS[url])
                    continue
                target = resolve_reference(relative, url)
                if target is not None:
                    pending.append(target)
    return found


def article_sources():
    folder = ROOT / ARTICLE
    sources = {ENTRY}
    for directory, folders, files in folder.walk():
        folders[:] = [name for name in folders if name != "__pycache__"]
        for name in folders:
            child = directory / name
            if child.is_symlink() or child.is_junction():
                raise ValueError(f"Linked article directory: {child.relative_to(ROOT)}")
        for name in files:
            if name != ".DS_Store":
                sources.add(PurePosixPath((directory / name).relative_to(ROOT).as_posix()))
    return sources


def export(make_zip):
    for path in (PRIVATE, DESTINATION, ARCHIVE):
        if path.resolve() != path:
            raise ValueError(f"Export path must stay in the workspace: {path}")
    if DESTINATION.exists() and not DESTINATION.is_dir():
        raise ValueError(f"Expected an export directory: {DESTINATION}")
    entries = article_sources()
    files = dependencies(ROOT, entries)
    PRIVATE.mkdir(exist_ok=True)

    with TemporaryDirectory(prefix=".export-", dir=PRIVATE) as temp:
        work = Path(temp)
        stage = work / "source"
        stage.mkdir()
        for relative in sorted(files):
            destination = stage / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(exact_file(ROOT, relative), destination)
        (stage / "README.txt").write_text(NOTE, encoding="utf-8")
        if dependencies(stage, entries) != files:
            raise ValueError("Staged dependencies differ from the source bundle.")

        if make_zip:
            with ZipFile(work / ARCHIVE.name, "w", compression=ZIP_DEFLATED) as archive:
                for relative in sorted(files | {PurePosixPath("README.txt")}):
                    archive.write(stage / relative, relative.as_posix())

        previous = work / "previous"
        if DESTINATION.exists():
            DESTINATION.rename(previous)
        try:
            stage.rename(DESTINATION)
        except OSError:
            if previous.exists():
                previous.rename(DESTINATION)
            raise
        if make_zip:
            (work / ARCHIVE.name).replace(ARCHIVE)

    print(f"Exported {len(files)} source files and a launch note to {DESTINATION.relative_to(ROOT)}")
    if make_zip:
        print(f"ZIP: {ARCHIVE.relative_to(ROOT)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", action="store_true", help="also write export_source.zip")
    args = parser.parse_args()
    try:
        export(args.zip)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Export failed: {error}\n")
