// 핵심 흐름을 사람처럼 눌러 보고, 화면마다 넘침·작은 버튼·콘솔 에러를 잰다.
//   node scripts/ux-check/run.cjs   (먼저 stack.sh up)
// 결과: $UX_OUT(/tmp/ux-check)/report.json + 화면 *.png. 흐름이 하나라도 깨지면 종료 코드 1.
// playwright는 실행 환경에 깔린 것을 쓴다 — 의존성에 넣지 않았다.
const fs = require('fs');
const { chromium } = require('playwright');

// eslint-config-next가 데려오는 것 — 따로 설치하지 않았다
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const BASE = 'http://127.0.0.1:3000';
const OUT = process.env.UX_OUT || '/tmp/ux-check';
const PASSWORD = 'ux-check-1234';
const PHONE = { width: 393, height: 852 };
const MIN_TOUCH = 36; // CLAUDE.md 「할 일 카드 정렬」의 가장 작은 탭 영역

const steps = [];
const issues = [];

async function step(name, fn) {
  const started = Date.now();
  try {
    await fn();
    steps.push({ name, ok: true, ms: Date.now() - started });
  } catch (e) {
    steps.push({ name, ok: false, ms: Date.now() - started, error: String(e.message).split('\n')[0] });
  }
}

async function open(browser, who, { viewport = PHONE, scheme = 'light', locale = 'ko-KR' } = {}) {
  const phone = viewport.width < 640;
  const context = await browser.newContext({
    viewport, locale, colorScheme: scheme, isMobile: phone, hasTouch: phone, timezoneId: 'Asia/Seoul',
  });
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  page.on('console', m => m.type() === 'error' && issues.push({ kind: 'console', who, text: m.text().slice(0, 300) }));
  page.on('pageerror', e => issues.push({ kind: 'pageerror', who, text: String(e).slice(0, 300) }));
  if (who) {
    await page.goto(`${BASE}/login?next=/board`);
    await page.locator('input[type=email]').fill(`${who}@ux.test`);
    await page.locator('input[type=password]').fill(PASSWORD);
    await page.locator('button[type=submit]').click();
    await page.waitForURL('**/board**');
  }
  return page;
}

/** 화면 한 장 + 그 화면에서 잰 것 */
async function look(page, name) {
  await page.waitForTimeout(450); // 시트·페이드가 멎은 뒤
  await page.screenshot({ path: `${OUT}/${name}.png` });
  const found = await page.evaluate(min => {
    const out = [];
    const W = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > W + 1) out.push({ kind: 'overflow-x', text: `페이지 폭 ${document.documentElement.scrollWidth} > ${W}` });
    for (const el of document.querySelectorAll('button, a[href], input, textarea, [role=button]')) {
      const r = el.getBoundingClientRect();
      const onScreen = r.width > 0 && r.right > 0 && r.left < W && r.bottom > 0 && r.top < innerHeight;
      if (!onScreen) continue;
      const label = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || '').trim().slice(0, 40);
      if (!label && el.tagName !== 'INPUT') out.push({ kind: 'no-label', text: el.outerHTML.slice(0, 120) });
      // 문장 속 링크는 글자 크기 그대로가 맞다
      const inline = getComputedStyle(el).display === 'inline';
      if (W >= 640 || inline || Math.min(r.width, r.height) >= min) continue;
      if (r.top < 0 || r.bottom > innerHeight) continue; // 화면 끝에 잘린 것은 크기를 잴 수 없다
      // 그려진 크기가 아니라 실제로 눌리는 크기를 잰다 — ::after로 넓힌 자리까지. 가려진 것은 건너뛴다
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = (dx, dy) => { const e = document.elementFromPoint(x + dx, y + dy); return !!e && (el.closest('label') ?? el).contains(e); };
      if (!hit(0, 0)) continue;
      const reach = (dx, dy) => { let n = 0; while (n < 60 && hit(dx * (n + 1), dy * (n + 1))) n++; return n; };
      const w = Math.max(r.width, reach(1, 0) + reach(-1, 0) + 1), h = Math.max(r.height, reach(0, 1) + reach(0, -1) + 1);
      if (Math.min(w, h) < min) out.push({ kind: 'small-target', text: `${label} ${Math.round(w)}×${Math.round(h)}` });
    }
    return out;
  }, MIN_TOUCH);
  issues.push(...found.map(f => ({ ...f, screen: name })));
}

const card = (page, title) => page.locator('li, article, div').filter({ hasText: title }).filter({ has: page.locator('button') }).last();

async function ownerFlow(browser) {
  const page = await open(browser, 'owner');
  const mate = await open(browser, 'mate');
  await step('보드가 열린다', () => page.getByText('주간 회의 자료 만들기').first().waitFor());
  await look(page, 'board-phone');

  await step('할 일을 추가하면 바로 보인다', async () => {
    await page.getByPlaceholder('할 일 추가').fill('점검용 새 할 일');
    await page.getByRole('button', { name: '추가', exact: true }).first().click();
    await page.getByText('점검용 새 할 일').first().waitFor({ timeout: 1000 });
  });
  await step('팀원 화면에 실시간으로 나타난다', () => mate.getByText('점검용 새 할 일').first().waitFor({ state: 'attached', timeout: 5000 }));
  await step('카드를 펼쳐 메모를 남긴다', async () => {
    await page.getByText('점검용 새 할 일').first().click();
    await look(page, 'card-open-phone');
    await page.getByPlaceholder('메모 남기기').fill('메모 한 줄');
    await page.getByRole('button', { name: '메모 등록' }).click();
    await page.getByText('메모 한 줄').first().waitFor({ timeout: 1000 });
  });
  await step('연결이 끊겨 저장에 실패하면 적은 글이 남는다', async () => {
    const cut = r => (r.request().method() === 'POST' ? r.abort() : r.continue());
    await page.route('**/board*', cut);
    const note = page.getByPlaceholder('메모 남기기');
    await note.fill('사라지면 안 되는 메모');
    await page.getByRole('button', { name: '메모 등록' }).click();
    await page.locator('[data-sonner-toast]', { hasText: '연결이 불안정해요' }).first().waitFor();
    await page.waitForTimeout(300);
    const left = [await note.inputValue()];
    await note.fill('');
    // 추가 칸으로 옮기면 카드가 접힌다 — 메모 칸은 그 전에 본다
    const add = page.getByPlaceholder('할 일 추가');
    await add.fill('사라지면 안 되는 할 일');
    await page.getByRole('button', { name: '추가', exact: true }).first().click();
    await page.waitForTimeout(600);
    await look(page, 'save-failed-phone');
    left.push(await add.inputValue());
    await page.unroute('**/board*', cut);
    if (left[0] !== '사라지면 안 되는 메모' || left[1] !== '사라지면 안 되는 할 일') throw new Error(`남은 글: ${JSON.stringify(left)}`);
    await add.fill('');
    // 빨간 토스트가 사라져야 다음 단계가 자기 토스트를 본다
    await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 10000 });
    if (!(await note.isVisible())) await page.getByText('점검용 새 할 일').first().click();
    await note.waitFor();
  });
  await step('오프라인에서 적고 창을 닫아도 다음에 열 때 보내진다', async () => {
    const off = await open(browser, 'owner');
    const add = off.getByPlaceholder('할 일 추가').first();
    await add.waitFor();
    await off.waitForLoadState('networkidle');
    await off.context().setOffline(true);
    await add.fill('지하철에서 적은 일');
    await add.press('Enter');
    await off.getByText('오프라인 · 연결되면 1개를 보낼게요').waitFor();
    await look(off, 'offline-phone');
    await off.waitForTimeout(600); // 보드 캐시가 적힐 시간(useBoardCache)
    const context = off.context();
    await off.close();
    await context.setOffline(false);
    const again = await context.newPage();
    await again.goto(`${BASE}/board`);
    await mate.getByText('지하철에서 적은 일').first().waitFor({ state: 'attached' });
    await again.waitForFunction(() => !localStorage.getItem('todolight_outbox'));
    await again.getByText('지하철에서 적은 일').first().waitFor();
    await context.close();
  });
  await step('팀원에게 넘기는 시트가 열린다', async () => {
    await page.getByRole('button', { name: '넘기기' }).first().click();
    const sheet = page.getByRole('dialog');
    await sheet.waitFor();
    await look(page, 'give-phone');
    // 저장에 실패하면 시트를 다시 열었을 때 적은 글이 남아 있어야 한다
    const cut = r => (r.request().method() === 'POST' ? r.abort() : r.continue());
    await page.route('**/board*', cut);
    await sheet.getByRole('textbox').fill('이거 부탁해요');
    await sheet.getByText('이도윤').click();
    const failed = page.locator('[data-sonner-toast]', { hasText: '연결이 불안정해요' });
    await failed.first().waitFor();
    await sheet.waitFor({ state: 'detached' });
    await page.unroute('**/board*', cut);
    // 마우스가 토스트 위에 머물면 sonner가 사라지는 시계를 멈춘다 — 비켜 준다
    await page.mouse.move(5, 5);
    await failed.first().waitFor({ state: 'detached', timeout: 10000 });
    const again = page.getByRole('button', { name: '넘기기' }).first();
    if (!(await again.isVisible())) await page.getByText('점검용 새 할 일').first().click();
    await again.click();
    await sheet.waitFor();
    const kept = await sheet.getByRole('textbox').inputValue();
    if (kept !== '이거 부탁해요') throw new Error(`남은 메모: ${JSON.stringify(kept)}`);
    await sheet.getByText('이도윤').click();
    await mate.getByText('김하늘이 넘김').first().waitFor({ state: 'attached', timeout: 5000 });
  });
  await step('토스트가 테마 색 알약으로 뜬다', async () => {
    const toast = page.locator('[data-sonner-toast]').first();
    await toast.waitFor();
    await look(page, 'toast-phone');
    const [bg, accent] = await toast.evaluate(el => {
      const probe = Object.assign(document.createElement('i'), { style: 'background: var(--color-accent)' });
      document.body.append(probe);
      const colors = [el, probe].map(e => getComputedStyle(e).backgroundColor);
      probe.remove();
      return colors;
    });
    if (bg !== accent) throw new Error(`토스트 배경 ${bg} ≠ ${accent}`);
  });
  await step('검색이 끝낸 일까지 찾는다', async () => {
    await page.getByRole('button', { name: '검색' }).first().click();
    await page.getByPlaceholder('제목이나 메모로 찾기').fill('배포 노트');
    await page.getByRole('dialog').getByText('배포 노트 정리').first().waitFor();
    await look(page, 'search-phone');
    await page.keyboard.press('Escape');
  });
  await step('메뉴 시트가 열린다', async () => {
    await page.getByRole('button', { name: '메뉴' }).last().click();
    await page.getByRole('dialog').getByText('로그아웃').waitFor();
    await look(page, 'menu-phone');
  });
  for (const [path, text, name] of [['/team', '점검 팀', 'team-phone'], ['/me', '문의', 'me-phone'], ['/orgs/new', '조직', 'neworg-phone']]) {
    await step(`${path} 화면이 열린다`, async () => {
      await page.goto(BASE + path);
      await page.getByText(text).first().waitFor();
      await look(page, name);
    });
  }
  await step('팀 화면에서 바꾼 멤버 순서가 보드에도 남는다', async () => {
    await page.goto(`${BASE}/team`);
    await page.getByRole('button', { name: '순서 바꾸기' }).click();
    const handles = page.getByRole('button', { name: /옮기기/ });
    await handles.first().waitFor();
    const last = (await handles.last().getAttribute('aria-label')).split(' 옮기기')[0];
    const from = await handles.last().boundingBox(), to = await handles.first().boundingBox();
    const x = from.x + from.width / 2;
    await page.mouse.move(x, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, to.y + 4, { steps: 12 });
    const saved = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/team'));
    await page.mouse.up();
    await saved;
    await look(page, 'team-reorder-phone');
    await page.goto(`${BASE}/board`);
    await page.locator('main button', { hasText: last }).first().waitFor();
    const chips = await page.locator('main button.rounded-full').allInnerTexts();
    if (!chips[1]?.includes(last)) throw new Error(`둘째 칩이 ${last}이 아니에요: ${chips.slice(0, 3)}`);
  });
  await step('초대 링크로 처음 온 사람이 가입하고 바로 조직에 들어온다', async () => {
    await page.goto(`${BASE}/team`);
    await page.getByRole('button', { name: '초대 링크 만들기' }).click();
    const code = await page.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/).innerText();
    await look(page, 'team-link-phone');
    const guest = await open(browser, null);
    await guest.goto(`${BASE}/join`);
    await look(guest, 'join-code-phone');
    await guest.getByPlaceholder('ABCD-2345').fill(code.toLowerCase());
    await guest.getByRole('button', { name: '다음' }).click();
    await guest.getByText('점검 팀').first().waitFor();
    await look(guest, 'join-phone');
    await guest.getByRole('link', { name: '가입하고 참여하기' }).click();
    const tag = Date.now().toString(36);
    await guest.locator('input[autocomplete=name]').fill('링크로 온 사람');
    await guest.getByPlaceholder('초대받을 때 쓰는 아이디').fill(`ux_${tag}`);
    await guest.locator('input[type=email]').fill(`link-${tag}@ux.test`);
    await guest.locator('input[type=password]').fill(PASSWORD);
    await guest.locator('button[type=submit]').click();
    await guest.getByRole('button', { name: '참여하기' }).click();
    await guest.waitForURL('**/board**');
    await guest.getByText('주간 회의 자료 만들기').first().waitFor({ state: 'attached' });
    await guest.goto(`${BASE}/join/ZZZZZZZZ`);
    await guest.getByText('쓸 수 없는 초대예요').waitFor();
    await look(guest, 'join-invalid-phone');
  });
  await step('이미 가입한 이메일이면 적은 값을 둔 채 로그인으로 바꿔 준다', async () => {
    const guest = await open(browser, null);
    await guest.goto(`${BASE}/login?mode=signup`);
    await guest.getByPlaceholder('초대받을 때 쓰는 아이디').fill('ux_again');
    await guest.locator('input[type=email]').fill('owner@ux.test');
    await guest.locator('input[type=password]').fill(PASSWORD);
    await guest.locator('button[type=submit]').click();
    await guest.getByText('이미 가입한 이메일이에요').waitFor();
    await look(guest, 'login-registered-phone');
    await guest.locator('button[type=submit]', { hasText: '로그인' }).click();
    await guest.waitForURL('**/board**');
  });
  for (const scheme of ['light', 'dark']) {
    await step(`작은 글씨가 읽히고 목록이 목록으로 읽힌다 (${scheme})`, async () => {
      await page.emulateMedia({ colorScheme: scheme });
      const bad = [];
      for (const path of ['/board', '/team', '/me']) {
        await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(600); // 나타나는 페이드가 끝나야 대비를 제대로 잰다
        await page.evaluate(AXE);
        // 끝낸 일의 줄 그은 제목은 일부러 흐리다
        const found = await page.evaluate(() =>
          globalThis.axe.run({ exclude: [['.line-through']] }, { runOnly: ['color-contrast', 'list', 'listitem', 'button-name', 'label', 'page-has-heading-one'] })
            .then(r => r.violations.map(v => `${v.id}×${v.nodes.length} ${v.nodes[0].html.slice(0, 90)} ${v.nodes[0].any[0]?.message ?? ''}`)));
        bad.push(...found.map(f => `${path} ${f}`));
      }
      await page.emulateMedia({ colorScheme: 'light' });
      if (bad.length) throw new Error(bad.join(' | '));
    });
  }
  await step('설정을 바로 열어도 내 값이 채워져 있다', async () => {
    await page.goto(`${BASE}/me`);
    await page.locator('input[value="김하늘"]').waitFor();
    await page.locator('input[value="ux_owner"]').waitFor();
  });
  await step('남의 할 일은 메모를 남겨야 대신 끝난다', async () => {
    await mate.getByText('주간 회의 자료 만들기').first().scrollIntoViewIfNeeded();
    await card(mate, '주간 회의 자료 만들기').getByRole('button', { name: '완료로 표시' }).first().click();
    const sheet = mate.getByRole('dialog');
    await sheet.waitFor();
    await look(mate, 'handoff-phone');
    // 저장에 실패하면 시트를 다시 열었을 때 적은 글이 남아 있어야 한다
    const cut = r => (r.request().method() === 'POST' ? r.abort() : r.continue());
    await mate.route('**/board*', cut);
    await sheet.locator('textarea').fill('제가 만들어 뒀어요');
    await sheet.getByRole('button', { name: '완료 처리' }).click();
    await mate.locator('[data-sonner-toast]', { hasText: '연결이 불안정해요' }).first().waitFor();
    await sheet.waitFor({ state: 'detached' });
    await mate.unroute('**/board*', cut);
    await card(mate, '주간 회의 자료 만들기').getByRole('button', { name: '완료로 표시' }).first().click();
    await sheet.waitFor();
    const kept = await sheet.locator('textarea').inputValue();
    if (kept !== '제가 만들어 뒀어요') throw new Error(`남은 메모: ${JSON.stringify(kept)}`);
    await sheet.getByRole('button', { name: '완료 처리' }).click();
    await page.goto(`${BASE}/board`);
    await page.getByText('이도윤이 대신 끝냈어요').first().waitFor();
    await look(page, 'awaiting-ack-phone');
  });
}

async function otherScreens(browser) {
  await Promise.all([
    step('PC·어두운 화면', async () => {
      const page = await open(browser, 'mate', { viewport: { width: 1280, height: 800 }, scheme: 'dark' });
      await page.getByText('고객 문의 답장').first().waitFor();
      await look(page, 'board-desktop-dark');
    }),
    step('영어·할 일이 많은 사람', async () => {
      const page = await open(browser, 'long', { locale: 'en-US' });
      await page.getByText('Prepare onboarding checklist item 1').first().waitFor();
      await look(page, 'board-phone-en');
    }),
    step('조직 없이 초대만 온 사람이 수락해 보드에 들어간다', async () => {
      const page = await open(browser, 'invited');
      await page.getByText('초대가 와 있어요').first().waitFor();
      await look(page, 'invited-phone');
      await page.getByRole('button', { name: /받은 초대 보기/ }).first().click();
      await page.getByRole('dialog').getByRole('button', { name: '수락' }).click();
      await page.getByPlaceholder('할 일 추가').waitFor();
    }),
    step('로그인 전 화면', async () => {
      const page = await open(browser, null);
      for (const [path, name] of [['/', 'landing-phone'], ['/login', 'login-phone'], ['/legal/privacy', 'privacy-phone']]) {
        await page.goto(BASE + path);
        await look(page, name);
      }
    }),
  ]);
}

(async () => {
  const browser = await chromium.launch();
  try {
    await step('방장·팀원 흐름', () => ownerFlow(browser));
    await otherScreens(browser);
  } finally {
    await browser.close();
  }
  // 같은 버튼이 여러 화면에 나온다 — 처음 본 화면만 남긴다
  const unique = [...new Map([...issues].reverse().map(i => [`${i.kind}|${i.text}`, i])).values()].reverse();
  fs.writeFileSync(`${OUT}/report.json`, JSON.stringify({ at: new Date().toISOString(), steps, issues: unique }, null, 2));
  for (const s of steps) console.log(`${s.ok ? '✓' : '✗'} ${s.name} ${s.ms}ms ${s.error ?? ''}`);
  for (const i of unique) console.log(`- [${i.kind}] ${i.screen ?? i.who ?? ''} ${i.text}`);
  process.exit(steps.every(s => s.ok) ? 0 : 1);
})();
