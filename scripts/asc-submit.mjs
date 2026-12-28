#!/usr/bin/env node
// App Store Connect API로 심사 상태를 보고 새 버전을 제출한다. 브라우저 로그인이 필요 없다.
//   node scripts/asc-submit.mjs status    최근 버전과 심사 상태, 이번 빌드의 처리 상태. 아무것도 바꾸지 않는다
//   node scripts/asc-submit.mjs prepare   새 버전을 만들고 빌드 · 새로운 기능 · 심사 메모를 채운다
//   node scripts/asc-submit.mjs submit    prepare까지 하고 심사에 제출한다
//   node scripts/asc-submit.mjs cancel    심사 대기 중인 이 버전의 제출을 거둔다(새 빌드로 바꿔 낼 때). 이어서 submit
//
// 키는 저장소에 넣지 않는다. Mac의 아래 두 파일을 읽는다(만드는 법: docs/ios-release.md 「API 키」).
//   ~/.appstoreconnect/todolight.json               {"keyId": "…", "issuerId": "…"}
//   ~/.appstoreconnect/private_keys/AuthKey_<keyId>.p8
//
// 구독·가격·판매 국가·개인정보 설문은 다루지 않는다 — 늘 사람에게 묻는 일이다(docs/weekly-cycle.md 「승인」).
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ID = '6845053852';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.ASC_BASE ?? 'https://api.appstoreconnect.apple.com';
const KEY_DIR = process.env.ASC_KEY_DIR ?? path.join(homedir(), '.appstoreconnect');

/** 이미 공개됐거나 다음 버전에 자리를 내준 상태 — 새 버전을 만들어도 된다 */
const FINISHED = ['READY_FOR_DISTRIBUTION', 'REPLACED_WITH_NEW_VERSION'];
/** 고칠 수 있는 상태. 거절된 것은 사유를 먼저 고쳐야 하므로 넣지 않는다 */
const EDITABLE = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED'];

const LOCALES = [
  ['ko', '한국어', '이번 버전의 새로운 기능'],
  ['en-US', 'English (U.S.)', "What's New in This Version"],
  ['ja', '日本語', 'このバージョンの新機能'],
  ['zh-Hans', '简体中文', '此版本的新内容'],
];

/** docs/app-store-listing.md에서 언어별 새로운 기능과 심사 메모를 꺼낸다 */
export function parseListing(text) {
  const block = (section, label) => {
    const body = text.split(/^## /m).find(s => s.startsWith(`${section}\n`));
    const after = body?.split(`**${label}**`)[1];
    const found = after?.match(/```\n([\s\S]*?)\n```/)?.[1];
    if (!found) throw new Error(`docs/app-store-listing.md에서 「${section} · ${label}」을 못 찾았어요`);
    return found;
  };
  return {
    whatsNew: Object.fromEntries(LOCALES.map(([code, section, label]) => [code, block(section, label)])),
    notes: block('App Review 정보', '메모(Notes)'),
  };
}

function readProject() {
  const yml = readFileSync(path.join(ROOT, 'ios/TodoLight/project.yml'), 'utf8');
  const value = key => yml.match(new RegExp(`^ *${key}: *"([^"]+)"`, 'm'))[1];
  return { version: value('MARKETING_VERSION'), build: value('CURRENT_PROJECT_VERSION') };
}

let cached = { token: '', until: 0 };
/** Apple은 20분이 넘는 토큰을 거절한다. 빌드 처리를 기다리다 넘길 수 있어 다시 만든다 */
function token() {
  const now = Math.floor(Date.now() / 1000);
  if (now < cached.until) return cached.token;
  const { keyId, issuerId } = JSON.parse(readFileSync(path.join(KEY_DIR, 'todolight.json'), 'utf8'));
  const key = createPrivateKey(readFileSync(path.join(KEY_DIR, 'private_keys', `AuthKey_${keyId}.p8`)));
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const head = `${part({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${part({
    iss: issuerId,
    iat: now,
    exp: now + 15 * 60,
    aud: 'appstoreconnect-v1',
  })}`;
  const signature = sign('sha256', Buffer.from(head), { key, dsaEncoding: 'ieee-p1363' });
  cached = { token: `${head}.${signature.toString('base64url')}`, until: now + 14 * 60 };
  return cached.token;
}

async function api(method, url, data) {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: data && JSON.stringify({ data }),
  });
  const text = await res.text();
  if (!res.ok) {
    let reason = text.slice(0, 500);
    try {
      reason = JSON.parse(text).errors.map(e => `${e.code}: ${e.detail}`).join('\n  ');
    } catch {
      // JSON이 아닌 응답은 앞부분만 그대로 보여 준다
    }
    throw new Error(`${method} ${url} → ${res.status}\n  ${reason}`);
  }
  return text ? JSON.parse(text) : null;
}

const ref = (type, id) => ({ data: { type, id } });

const listVersions = async () =>
  (await api('GET', `/v1/apps/${APP_ID}/appStoreVersions?filter[platform]=IOS&limit=10`)).data;

const findBuild = async ({ version, build }) =>
  (
    await api(
      'GET',
      `/v1/builds?filter[app]=${APP_ID}&filter[version]=${build}&filter[preReleaseVersion.version]=${version}`
    )
  ).data[0];

async function status(project) {
  for (const v of await listVersions()) {
    console.log(`${v.attributes.versionString}  ${v.attributes.appVersionState}  ${v.attributes.releaseType ?? ''}`);
  }
  const build = await findBuild(project);
  console.log(`빌드 ${project.version} (${project.build})  ${build?.attributes.processingState ?? '아직 없음'}`);
}

async function waitForBuild(project) {
  for (let i = 0; i < 40; i++) {
    const build = await findBuild(project);
    const state = build?.attributes.processingState;
    if (state === 'VALID') return build;
    if (state === 'FAILED' || state === 'INVALID') throw new Error(`빌드 처리가 실패했어요: ${state}`);
    if (i === 0) console.log(`빌드 처리를 기다려요 (${state ?? '아직 안 보임'})`);
    await new Promise(done => setTimeout(done, 60_000));
  }
  throw new Error('40분이 지나도 빌드 처리가 끝나지 않았어요');
}

async function prepare(project) {
  const versions = await listVersions();
  let version = versions.find(v => v.attributes.versionString === project.version);
  const blocking = versions.find(v => v !== version && !FINISHED.includes(v.attributes.appVersionState));
  if (blocking) {
    const { versionString, appVersionState } = blocking.attributes;
    throw new Error(`${versionString}이 아직 끝나지 않았어요: ${appVersionState}. 새로 제출하지 않아요`);
  }
  if (version && !EDITABLE.includes(version.attributes.appVersionState)) {
    throw new Error(`${project.version}은 이미 ${version.attributes.appVersionState} 상태예요`);
  }

  const build = await waitForBuild(project);
  const listing = parseListing(readFileSync(path.join(ROOT, 'docs/app-store-listing.md'), 'utf8'));

  version ??= (
    await api('POST', '/v1/appStoreVersions', {
      type: 'appStoreVersions',
      attributes: { platform: 'IOS', versionString: project.version, releaseType: 'AFTER_APPROVAL' },
      relationships: { app: ref('apps', APP_ID) },
    })
  ).data;
  await api('PATCH', `/v1/appStoreVersions/${version.id}/relationships/build`, { type: 'builds', id: build.id });

  const url = `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=50`;
  const locales = (await api('GET', url)).data;
  const missing = locales.filter(l => !listing.whatsNew[l.attributes.locale]).map(l => l.attributes.locale);
  if (missing.length || locales.length !== LOCALES.length) {
    throw new Error(`스토어 언어가 문서와 달라요: ${locales.map(l => l.attributes.locale).join(', ')}`);
  }
  for (const { id, attributes } of locales) {
    await api('PATCH', `/v1/appStoreVersionLocalizations/${id}`, {
      type: 'appStoreVersionLocalizations',
      id,
      attributes: { whatsNew: listing.whatsNew[attributes.locale] },
    });
  }

  const review = (await api('GET', `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`)).data;
  if (!review?.attributes.demoAccountRequired || !review.attributes.demoAccountName) {
    throw new Error('심사 정보에 데모 계정이 없어요. App Store Connect에서 직접 넣어야 해요');
  }
  await api('PATCH', `/v1/appStoreReviewDetails/${review.id}`, {
    type: 'appStoreReviewDetails',
    id: review.id,
    attributes: { notes: listing.notes },
  });

  // 보낸 값이 아니라 저장된 값으로 확인한다
  for (const { attributes } of (await api('GET', url)).data) {
    if (attributes.whatsNew?.trim() !== listing.whatsNew[attributes.locale].trim()) {
      throw new Error(`${attributes.locale} 문구가 저장되지 않았어요`);
    }
  }
  console.log(`${project.version} (${project.build}) 준비 끝 — 문구 ${locales.length}개 언어, 심사 메모, 빌드 연결`);
  return version;
}

/**
 * 심사 대기 중인 제출을 거둔다. 줄을 새로 서야 하므로 바꿔 낼 빌드가 준비된 뒤에만,
 * 그리고 심사가 아직 시작되지 않았을 때만 한다.
 */
async function cancel(project) {
  const current = async () =>
    (await listVersions()).find(v => v.attributes.versionString === project.version);
  const version = await current();
  const state = version?.attributes.appVersionState;
  if (state !== 'WAITING_FOR_REVIEW') throw new Error(`${project.version}은 ${state ?? '없는'} 상태라 거두지 않아요`);
  const attached = (await api('GET', `/v1/appStoreVersions/${version.id}/build`)).data;
  const build = await waitForBuild(project);
  if (attached?.id === build.id) throw new Error(`빌드 ${project.build}이 이미 심사 대기 중이에요. 거둘 이유가 없어요`);

  const waiting = (
    await api(
      'GET',
      `/v1/reviewSubmissions?filter[app]=${APP_ID}&filter[platform]=IOS&filter[state]=WAITING_FOR_REVIEW`
    )
  ).data;
  if (waiting.length !== 1) throw new Error(`심사 대기 중인 제출이 ${waiting.length}개예요. 거두지 않았어요`);
  await api('PATCH', `/v1/reviewSubmissions/${waiting[0].id}`, {
    type: 'reviewSubmissions',
    id: waiting[0].id,
    attributes: { canceled: true },
  });
  for (let i = 0; i < 20; i++) {
    const now = (await current()).attributes.appVersionState;
    if (EDITABLE.includes(now)) {
      console.log(`${project.version} 제출을 거뒀어요 — ${now}`);
      return;
    }
    await new Promise(done => setTimeout(done, 15_000));
  }
  throw new Error('거두기를 요청했지만 5분이 지나도 고칠 수 있는 상태가 되지 않았어요. status로 확인해 주세요');
}

async function submit(project) {
  const version = await prepare(project);
  const drafts = await api(
    'GET',
    `/v1/reviewSubmissions?filter[app]=${APP_ID}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW`
  );
  const submission =
    drafts.data[0] ??
    (
      await api('POST', '/v1/reviewSubmissions', {
        type: 'reviewSubmissions',
        attributes: { platform: 'IOS' },
        relationships: { app: ref('apps', APP_ID) },
      })
    ).data;

  const itemsUrl = `/v1/reviewSubmissions/${submission.id}/items?include=appStoreVersion`;
  const isThisVersion = item => item.relationships?.appStoreVersion?.data?.id === version.id;
  let items = (await api('GET', itemsUrl)).data;
  if (!items.length) {
    await api('POST', '/v1/reviewSubmissionItems', {
      type: 'reviewSubmissionItems',
      relationships: {
        reviewSubmission: ref('reviewSubmissions', submission.id),
        appStoreVersion: ref('appStoreVersions', version.id),
      },
    });
    items = (await api('GET', itemsUrl)).data;
  }
  // 구독이나 다른 항목이 초안에 섞여 있으면 같이 나가 버린다
  if (items.length !== 1 || !isThisVersion(items[0])) {
    throw new Error(`제출 묶음에 이 버전 말고 다른 것이 있어요(${items.length}개). 제출하지 않았어요`);
  }

  const done = await api('PATCH', `/v1/reviewSubmissions/${submission.id}`, {
    type: 'reviewSubmissions',
    id: submission.id,
    attributes: { submitted: true },
  });
  console.log(`${project.version} (${project.build}) 심사 제출 — ${done.data.attributes.state}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const run = { status, prepare, submit, cancel }[process.argv[2]];
  if (!run) {
    console.error('쓰는 법: node scripts/asc-submit.mjs status | prepare | submit | cancel');
    process.exit(2);
  }
  try {
    await run(readProject());
  } catch (error) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }
}
