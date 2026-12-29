const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=process.env.CZ_TEST_ROOT || path.resolve(__dirname,'..');

test('manifest scopes host access to CHZZK and Naver cookie bridging while retaining required browser permissions',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
  assert.equal(manifest.version,'3.2.4');
  assert.deepEqual(manifest.host_permissions,[
    'https://chzzk.naver.com/*',
    'https://api.chzzk.naver.com/*',
    'https://nid.naver.com/*'
  ]);
  // Existing tab URL/pendingUrl checks and DNR tabIds require the tabs permission.
  assert.equal(manifest.permissions.includes('tabs'),true);
  assert.equal(manifest.permissions.includes('cookies'),true);
  assert.equal(manifest.permissions.includes('scripting'),true);
  assert.equal(manifest.permissions.includes('declarativeNetRequestWithHostAccess'),true);
});

test('workflow pins every third-party action and scopes write access to publishing',()=>{
  const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/build.yml'),'utf8');
  const uses=[...workflow.matchAll(/^\\s*- uses: ([^\\s#]+)(?:\\s+#.*)?$/gm)].map(match=>match[1]);
  assert(uses.length>0);
  for(const action of uses)assert.match(action,/@[a-f0-9]{40}$/);
  assert.match(workflow,/^permissions:\\n  contents: read$/m);
  assert.match(workflow,/^  publish:\\n    if: github\\.ref == 'refs\\/heads\\/main'[\\s\\S]*?    permissions:\\n      contents: write/m);
  assert.equal((workflow.match(/contents: write/g)||[]).length,1);
});
