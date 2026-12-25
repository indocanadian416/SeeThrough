// NO FALSE ALARMS. Ordinary content must never show red. Harmless test data.
import { test, expect } from '@playwright/test';
import { open, check } from './helpers.js';

const CASES = {
  'clean HTML': '<!DOCTYPE html><html><head><title>About us</title><meta name="description" content="We bake bread."></head><body><h1>About us</h1><p>We bake bread every morning.</p><a href="https://bakery.example/menu">Menu</a></body></html>',
  'newsletter with hidden preview': '<div style="display:none;max-height:0;overflow:hidden">This week: new spring recipes and a reader survey</div><table width="600"><tr><td><h1>Spring news</h1><p>Hello reader, here are this week\'s recipes.</p><a href="https://news.example/recipes">https://news.example/recipes</a></td></tr></table>',
  'menu with Forgot your password': '<nav><a href="/login">Sign in</a> <a href="/reset">Forgot your password?</a> <a href="/help">Help</a></nav><form><label>Email <input type="email" placeholder="you@mail.example"></label><label>Password <input type="password"></label><button>Sign in</button></form>',
  'README with a normal curl line': '# Tool\n\nInstall:\n\n```bash\ncurl -LO https://downloads.example/tool.tar.gz\ntar xzf tool.tar.gz\n```\n\nThen run `tool --help`.\n',
  'dark page': '<body style="background:#111;color:#eee"><h1>Night mode</h1><p>Light text on a dark page.</p></body>',
  'emoji': '<p>Great job 👍🏽 👩‍💻 ❤️ 🏴󠁧󠁢󠁳󠁣󠁴󠁿 🇨🇦</p>',
  'Hindi': '<p>नमस्ते, आप कैसे हैं? क्षमा करें।</p>',
  'Gujarati': '<p>કેમ છો? આજે હવામાન સરસ છે.</p>',
  'Arabic': '<p dir="rtl">مرحبا، كيف حالك؟ هذا نص عادي.</p>',
  'Persian': '<p dir="rtl">سلام، می‌خواهم کتاب بخوانم.</p>',
  'Hebrew': '<p dir="rtl">שלום, מה שלומך? זה טקסט רגיל.</p>',
  'plain email text': 'Hi Sam,\n\nThanks for lunch yesterday. The invoice is attached and due next month.\n\nBest,\nAlex',
  'shop checkout button': '<h2>Your cart</h2><p>1 item</p><button>Check out</button><p>Add to cart</p>',
  'screen-reader-only label': '<button><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Close menu</span>×</button>',
};

for (const [name, text] of Object.entries(CASES)) {
  test(`no false alarm: ${name}`, async ({ page }) => {
    await open(page);
    const c = await check(page, text);
    expect(c.state).toBe('done');
    expect(c.instruction, `${name} must not be red`).toBe(0);
    expect(c.level).not.toBe('danger');
  });
}
