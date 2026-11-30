"""Count English prose in the distribution-shift article."""
import re
from html.parser import HTMLParser
from pathlib import Path

ARTICLE = Path(__file__).resolve().parents[1] / "posts/distribution-shift/index.html"
LIMIT = 1200
WORDS = re.compile(r"(?<!\w)[A-Za-z]+(?:[’'-][A-Za-z]+)*(?!\w)")
VOID = set("area base br col embed hr img input link meta param source track wbr".split())
BLOCK = set("article aside blockquote br dd div dl dt figcaption figure footer "
            "h1 h2 h3 h4 h5 h6 header hr li main ol p section table td th tr ul".split())
EXCLUDED = set("script style template pre button canvas datalist input label output "
               "select textarea meter progress".split())


class ArticleProse(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.text = []

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        ignored = (
            (self.stack and self.stack[-1][1])
            or tag in EXCLUDED
            or "data-word-count-ignore" in attrs
            or (tag == "section" and attrs.get("id") == "references")
        )
        if tag in BLOCK:
            self.text.append(" ")
        if tag not in VOID:
            self.stack.append((tag, ignored))

    def handle_startendtag(self, tag, attributes):
        self.handle_starttag(tag, attributes)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag in BLOCK:
            self.text.append(" ")
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        if any(tag == "article" for tag, _ in self.stack) and not self.stack[-1][1]:
            self.text.append(data)


def count_words(html):
    parser = ArticleProse()
    parser.feed(html)
    parser.close()
    return len(WORDS.findall("".join(parser.text)))


if __name__ == "__main__":
    count = count_words(ARTICLE.read_text(encoding="utf-8"))
    print(f"Article prose: {count:,} / {LIMIT:,} words")
    if count > LIMIT:
        raise SystemExit(f"Word limit exceeded by {count - LIMIT:,}.")
