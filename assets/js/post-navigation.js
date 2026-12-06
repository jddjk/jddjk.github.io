import { postsBySection } from "./posts-data.js";

const article = document.querySelector("[data-post-section]");
const section = article.dataset.postSection;
const posts = postsBySection[section];
const current = new URL(location.pathname, location.origin);
if (current.pathname.endsWith("/")) current.pathname += "index.html";
const index = posts.findIndex(post => post.url.href === current.href);

const list = article.querySelector("[data-post-list]");
const sectionTitle = article.querySelector("#sidebar-posts-title");
sectionTitle.textContent = `More in ${section[0].toUpperCase()}${section.slice(1)}`;
const monthYear = new Intl.DateTimeFormat("en", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

for (const post of [...posts].reverse()) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = post.url;
  link.textContent = post.title;
  if (post === posts[index]) link.setAttribute("aria-current", "page");
  const date = document.createElement("time");
  date.dateTime = post.date;
  date.textContent = monthYear.format(new Date(post.date));
  link.append(date);
  item.append(link);
  list.append(item);
}

if (index !== -1) {
  for (const [direction, post] of [["previous", posts[index - 1]], ["next", posts[index + 1]]]) {
    if (!post) continue;
    const slot = article.querySelector(`[data-post-neighbor="${direction}"]`);
    const link = document.createElement("a");
    link.className = slot.className;
    link.href = post.url;
    slot.querySelector("strong").textContent = post.title;
    link.append(...slot.childNodes);
    slot.replaceWith(link);
  }
}
