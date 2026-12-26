import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

/**
 * Full REST + WebSocket contract test suite (Deliverable D5).
 * Run against local OR live deployed API:
 *   API_URL=http://localhost:4000 npm run test:contract
 *   API_URL=https://your-api.onrender.com ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run test:contract
 */
const API_URL = (process.env.API_URL || 'http://localhost:4000').replace(/\/$/, '');
const WS_URL = (
  process.env.WS_URL || API_URL.replace(/^http/, 'ws')
).replace(/\/$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

const uniq = Date.now();
const fanEmail = `fan_${uniq}@krikbuzz.test`;
const fanPassword = 'TestPassword123!';
let fanToken = '';
let adminToken = '';

test('GET /api/health returns { status: "ok" }', async () => {
  const res = await fetch(`${API_URL}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, { status: 'ok' });
});

test('POST /api/auth/signup creates fan account & rejects duplicate email (409)', async () => {
  const res = await fetch(`${API_URL}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: fanEmail,
      password: fanPassword,
      name: 'Contract Fan'
    })
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.ok(data.token);
  assert.equal(data.user.role, 'fan');
  fanToken = data.token;

  const dup = await fetch(`${API_URL}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: fanEmail,
      password: fanPassword,
      name: 'Contract Fan'
    })
  });
  assert.equal(dup.status, 409);
});

test('POST /api/auth/login validates credentials & rejects wrong password (401)', async () => {
  const bad = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: fanEmail, password: 'wrong' })
  });
  assert.equal(bad.status, 401);

  const ok = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: fanEmail, password: fanPassword })
  });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.ok(body.token);

  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    const aRes = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
    });
    assert.equal(aRes.status, 200);
    const aBody = await aRes.json();
    assert.equal(aBody.user.role, 'admin');
    adminToken = aBody.token;
  }
});

test('POST /api/matches/demo/simulate enforces 401 (no token), 403 (fan), and 200 (admin if provided)', async () => {
  const noAuth = await fetch(`${API_URL}/api/matches/demo/simulate`, { method: 'POST' });
  assert.equal(noAuth.status, 401);

  const asFan = await fetch(`${API_URL}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` }
  });
  assert.equal(asFan.status, 403);

  if (adminToken) {
    const asAdmin = await fetch(`${API_URL}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ action: 'step', count: 1 })
    });
    assert.equal(asAdmin.status, 200);
  }
});

test('GET /api/matches and /balls (?since= and ?tail=1) honor ordering contract', async () => {
  const mRes = await fetch(`${API_URL}/api/matches`);
  assert.equal(mRes.status, 200);
  const mBody = await mRes.json();
  assert.ok(Array.isArray(mBody.matches));
  assert.ok(mBody.matches.some((m) => m.id === 'demo'));

  const missing = await fetch(`${API_URL}/api/matches/does-not-exist/balls?since=0`);
  assert.equal(missing.status, 404);

  const bRes = await fetch(`${API_URL}/api/matches/demo/balls?since=0&limit=50`);
  assert.equal(bRes.status, 200);
  const bBody = await bRes.json();
  assert.ok(Array.isArray(bBody.balls));
  for (let i = 1; i < bBody.balls.length; i += 1) {
    assert.ok(bBody.balls[i].seq > bBody.balls[i - 1].seq, 'balls must be strictly ascending by seq');
  }

  const tailRes = await fetch(`${API_URL}/api/matches/demo/balls?tail=1&limit=5`);
  assert.equal(tailRes.status, 200);
  const tailBody = await tailRes.json();
  assert.ok(Array.isArray(tailBody.balls));
  assert.ok(tailBody.balls.length <= 5);
  for (let i = 1; i < tailBody.balls.length; i += 1) {
    assert.ok(tailBody.balls[i].seq > tailBody.balls[i - 1].seq, 'tail balls must remain ascending by seq');
  }
});

test('WebSocket /ws rejects invalid matchId cleanly', async () => {
  const errorMsg = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_URL}/ws?matchId=invalid-match-id&since=0`);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('WS invalid-match test timed out'));
    }, 5000);
    ws.on('message', (buf) => {
      const msg = JSON.parse(buf.toString());
      if (msg.type === 'error') {
        clearTimeout(timer);
        ws.close();
        resolve(msg);
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
  assert.equal(errorMsg.type, 'error');
});

test('WebSocket /ws?matchId=demo&since=<seq> replays missed balls in order without duplicates', async () => {
  // Fetch the latest balls first so we can replay the tail deterministically
  const tailRes = await fetch(`${API_URL}/api/matches/demo/balls?tail=1&limit=5`);
  const tailBody = await tailRes.json();
  const tailBalls = tailBody.balls || [];
  const sinceSeq = tailBalls.length >= 2 ? tailBalls[0].seq : 0;

  const result = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${sinceSeq}`);
    const receivedSeqs = [];
    let sawConnected = false;
    let sawReady = false;
    let triggeredLive = false;

    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`WS replay timed out (connected=${sawConnected}, ready=${sawReady}, seqs=${receivedSeqs.length})`));
    }, 7000);

    ws.on('message', async (buf) => {
      const msg = JSON.parse(buf.toString());
      if (msg.type === 'connected') {
        sawConnected = true;
      } else if (msg.type === 'ball') {
        assert.ok(Number.isInteger(msg.seq), 'ball message must include integer seq');
        assert.ok(msg.seq > sinceSeq, `replayed seq ${msg.seq} must be > since ${sinceSeq}`);
        receivedSeqs.push(msg.seq);

        if (triggeredLive) {
          clearTimeout(timer);
          ws.close();
          resolve({ sawConnected, sawReady, receivedSeqs, gotLiveBall: true });
        }
      } else if (msg.type === 'resync') {
        sawReady = true;
        clearTimeout(timer);
        ws.close();
        resolve({ sawConnected, sawReady, receivedSeqs, resynced: true });
      } else if (msg.type === 'ready') {
        sawReady = true;
        if (adminToken && !triggeredLive) {
          triggeredLive = true;
          await fetch(`${API_URL}/api/matches/demo/simulate`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`
            },
            body: JSON.stringify({ action: 'step', count: 1 })
          });
        } else {
          clearTimeout(timer);
          ws.close();
          resolve({ sawConnected, sawReady, receivedSeqs, gotLiveBall: false });
        }
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  assert.equal(result.sawConnected, true);
  assert.equal(result.sawReady, true);

  // Verify strict ascending order with zero duplicates
  const seen = new Set();
  for (let i = 0; i < result.receivedSeqs.length; i += 1) {
    const seq = result.receivedSeqs[i];
    assert.equal(seen.has(seq), false, `duplicate seq received over WS: ${seq}`);
    seen.add(seq);
    if (i > 0) {
      assert.ok(seq > result.receivedSeqs[i - 1], 'WS seq values must be strictly increasing');
    }
  }
  if (adminToken && !result.resynced) {
    assert.equal(result.gotLiveBall, true, 'expected a live ball after WS ready when admin creds are set');
  }
});

test('POST /api/matches/demo/predictions enforces bucket (400), next-over only (409), save (201), duplicate (409)', async () => {
  const bad = await fetch(`${API_URL}/api/matches/demo/predictions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${fanToken}`
    },
    body: JSON.stringify({ innings: 99, over: 1, bucket: '99-100' })
  });
  assert.equal(bad.status, 400);

  // Far-future over must be rejected (409)
  const farFuture = await fetch(`${API_URL}/api/matches/demo/predictions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${fanToken}`
    },
    body: JSON.stringify({ innings: 9, over: 99, bucket: '6-10' })
  });
  assert.equal(farFuture.status, 409);

  // Fetch exact next predictable over and predict it (handle rare race if ball bowled mid-test)
  let accepted = false;
  let lastTarget = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const meRes = await fetch(`${API_URL}/api/matches/demo/predictions/me`, {
      headers: { Authorization: `Bearer ${fanToken}` }
    });
    assert.equal(meRes.status, 200);
    const { nextTarget } = await meRes.json();
    lastTarget = nextTarget;

    const ok = await fetch(`${API_URL}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fanToken}`
      },
      body: JSON.stringify({ innings: nextTarget.innings, over: nextTarget.over, bucket: '6-10' })
    });
    if (ok.status === 201) {
      accepted = true;
      break;
    }
    assert.equal(ok.status, 409);
  }
  assert.equal(accepted, true, 'expected next open over prediction to succeed with 201');

  const dup = await fetch(`${API_URL}/api/matches/demo/predictions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${fanToken}`
    },
    body: JSON.stringify({ innings: lastTarget.innings, over: lastTarget.over, bucket: '0-5' })
  });
  assert.equal(dup.status, 409);

  const lbRes = await fetch(`${API_URL}/api/matches/demo/leaderboard`);
  assert.equal(lbRes.status, 200);
  const lbBody = await lbRes.json();
  assert.ok(Array.isArray(lbBody.leaderboard));
});

test('POST /api/matches/demo/chat blocks abuse (422) and rate limits (429)', async () => {
  const abuse = await fetch(`${API_URL}/api/matches/demo/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${fanToken}`
    },
    body: JSON.stringify({ text: 'you are an idiot' })
  });
  assert.equal(abuse.status, 422);

  let got429 = false;
  for (let i = 0; i < 6; i += 1) {
    const r = await fetch(`${API_URL}/api/matches/demo/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fanToken}`
      },
      body: JSON.stringify({ text: `Go team! #${i}` })
    });
    if (r.status === 429) got429 = true;
  }
  assert.equal(got429, true);
});

test('POST /api/matches/demo/ask returns grounded answer and refuses unknown facts', async () => {
  const res = await fetch(`${API_URL}/api/matches/demo/ask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${fanToken}`
    },
    body: JSON.stringify({ question: 'Who is the top scorer?' })
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(typeof body.answer === 'string' && body.answer.length > 0);
  assert.equal(body.grounded, true);

  const refusal = await fetch(`${API_URL}/api/matches/demo/ask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${fanToken}`
    },
    body: JSON.stringify({ question: 'What is the ticket price for tomorrow?' })
  });
  assert.equal(refusal.status, 200);
  const refusalBody = await refusal.json();
  assert.equal(refusalBody.grounded, false);

  for (const trickyQ of ['Rohit Sharma ke kitne runs?', 'stadium mein kitne log?']) {
    const r = await fetch(`${API_URL}/api/matches/demo/ask`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fanToken}`
      },
      body: JSON.stringify({ question: trickyQ })
    });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.grounded, false, `expected refusal for: ${trickyQ}`);
  }
});

test('Teams & Players endpoints + self-registration + RBAC', async () => {
  const teamsRes = await fetch(`${API_URL}/api/teams`);
  assert.equal(teamsRes.status, 200);
  const teamsBody = await teamsRes.json();
  assert.ok(Array.isArray(teamsBody.teams));

  const playersRes = await fetch(`${API_URL}/api/players`);
  assert.equal(playersRes.status, 200);
  const playersBody = await playersRes.json();
  assert.ok(Array.isArray(playersBody.players));

  // Fan self-registers as a player (201) and duplicate is rejected (409)
  const reg = await fetch(`${API_URL}/api/players/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${fanToken}`
    },
    body: JSON.stringify({ name: 'Contract Player', role: 'all-rounder', jerseyNumber: 12 })
  });
  assert.equal(reg.status, 201);

  const regDup = await fetch(`${API_URL}/api/players/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${fanToken}`
    },
    body: JSON.stringify({ name: 'Contract Player', role: 'batter' })
  });
  assert.equal(regDup.status, 409);

  // Fan cannot access admin-only team/match/manual-ball routes (403)
  const createTeamFan = await fetch(`${API_URL}/api/teams`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ name: 'Blocked XI', shortName: 'BLK' })
  });
  assert.equal(createTeamFan.status, 403);

  const createMatchFan = await fetch(`${API_URL}/api/matches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ teamA: 'A', teamB: 'B' })
  });
  assert.equal(createMatchFan.status, 403);

  const manualBallFan = await fetch(`${API_URL}/api/matches/demo/manual-ball`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ runs: 4 })
  });
  assert.equal(manualBallFan.status, 403);
});

test('GET /api/status and /api/push/vapid-key return valid payloads', async () => {
  const sRes = await fetch(`${API_URL}/api/status`);
  assert.equal(sRes.status, 200);
  const sBody = await sRes.json();
  assert.equal(sBody.status, 'ok');
  assert.ok(sBody.instanceId);
  assert.ok(['local', 'redis'].includes(sBody.busMode));

  const pRes = await fetch(`${API_URL}/api/push/vapid-key`);
  assert.equal(pRes.status, 200);
  const pBody = await pRes.json();
  assert.equal(typeof pBody.enabled, 'boolean');

  const subRes = await fetch(`${API_URL}/api/push/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      matchId: 'demo',
      subscription: {
        endpoint: `https://push.example.test/${uniq}`,
        keys: { p256dh: 'test-p256dh-key', auth: 'test-auth-key' }
      }
    })
  });
  assert.equal(subRes.status, 201);
});
