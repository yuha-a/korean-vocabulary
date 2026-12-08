// Optimistic revision synchronization. Never silently overwrite concurrent edits.
const el=id=>document.getElementById(id), status=s=>el('cloudStatus').textContent=s;
const config=window.HAN_FIREBASE, owner=window.HAN_OWNER_UID;
let auth,db,api,ref,uid,working=false,conflict=false,timer,meta;
const metaKey=()=>`hanwords-cloud-meta:${uid}`;
const snapshot=()=>JSON.stringify(window.hanBridge.get());
const persist=()=>localStorage.setItem(metaKey(),JSON.stringify(meta));
function schedule(){clearTimeout(timer);timer=setTimeout(sync,1200)}
window.hanSync={changed(){if(uid)schedule()}};
function displayTime(){el('cloudTime').textContent=meta?.time?'最終同期：'+new Date(meta.time).toLocaleString('ja-JP'):''}
function accept(remote){window.hanBridge.apply(JSON.parse(remote.payload));meta={rev:remote.rev,base:snapshot(),time:Date.now()};persist();displayTime()}
async function sync(){if(!uid||working||conflict)return;if(!navigator.onLine){status('オフライン：端末に保存済み');return}working=true;const active=uid;try{
 const local=snapshot();const remote=await api.getDocFromServer(ref);if(uid!==active)return;const r=remote.exists()?remote.data():null;
 if(!meta){if(r){if(window.hanBridge.busy()){status('学習終了後に初回同期します');return}if(!confirm('クラウドに既存データがあります。端末のJSONバックアップを保存してからクラウドの内容を読み込みますか？ キャンセルすると同期を停止します。')){conflict=true;el('cloudResolve').hidden=false;status('初回同期の確認待ち');return}window.hanBridge.backup();accept(r);status('クラウド同期済み');return}if(!confirm('現在の端末データをクラウドに初回登録しますか？')){status('初回登録を保留');return}meta={rev:0,base:null};}
 const dirty=local!==meta.base;
 if((r?.rev||0)!==meta.rev){if(dirty||!r){conflict=true;el('cloudResolve').hidden=false;status('競合：両端末の変更を保護しています');return}if(window.hanBridge.busy()){status('学習終了後に同期します');return}accept(r);status('クラウド同期済み');return}
 if(dirty){if(new TextEncoder().encode(local).length>850000)throw Error('保存容量上限に近づいています。JSONをバックアップしてください');const rev=meta.rev;await api.runTransaction(db,async tx=>{const doc=await tx.get(ref);if((doc.exists()?doc.data().rev:0)!==rev)throw Error('REV_CONFLICT');tx.set(ref,{rev:rev+1,payload:local,updatedAt:api.serverTimestamp()})});if(uid!==active)return;meta={rev:rev+1,base:local,time:Date.now()};persist();}
 displayTime();status('クラウド同期済み');if(snapshot()!==meta.base)schedule();
 }catch(e){if(e.message==='REV_CONFLICT'){conflict=true;el('cloudResolve').hidden=false;status('競合：変更を保護しています')}else status('同期未完了：'+e.message+'（端末保存は維持）')}finally{working=false}}
async function resolve(){if(!uid||working||window.hanBridge.busy()){status('学習終了後に操作してください');return}try{const r=await api.getDocFromServer(ref);if(!r.exists()){status('クラウドデータなし。管理者に確認してください');return}window.hanBridge.backup();if(!confirm('端末のバックアップを保存しましたか？ OKでクラウド版を読み込みます。端末版の変更はJSONにのみ残ります。キャンセルで保留します。'))return;accept(r.data());conflict=false;el('cloudResolve').hidden=true;status('クラウド同期済み')}catch(e){status(e.message)}}
async function boot(){await window.hanReady;if(!config?.apiKey||!owner){status('Firebase未設定：端末保存で利用できます');el('cloudLogin').disabled=true;return}try{const [app,a,f]=await Promise.all(['app','auth','firestore'].map(n=>import(`https://www.gstatic.com/firebasejs/11.10.0/firebase-${n}.js`)));api=f;const instance=app.initializeApp(config);auth=a.getAuth(instance);db=f.getFirestore(instance);el('cloudLogin').onclick=async()=>{try{await a.signInWithPopup(auth,new a.GoogleAuthProvider())}catch(e){status('ログイン失敗：'+e.message)}};el('cloudLogout').onclick=async()=>{if(working){status('同期処理終了後にログアウトしてください');return}if(confirm('ログアウトしますか？ 端末のデータは残ります。'))await a.signOut(auth)};el('cloudNow').onclick=sync;el('cloudResolve').onclick=resolve;a.onAuthStateChanged(auth,async user=>{clearTimeout(timer);uid=null;meta=null;conflict=false;el('cloudResolve').hidden=true;el('cloudLogin').hidden=!!user;el('cloudLogout').hidden=!user;el('cloudNow').hidden=!user;el('cloudAccount').textContent=user?.email||'';if(!user){status('端末内保存');return}if(user.uid!==owner){status('許可されていないアカウント');await a.signOut(auth);return}uid=user.uid;ref=f.doc(db,'users',uid,'sync','snapshot');try{meta=JSON.parse(localStorage.getItem(metaKey())||'null')}catch{}displayTime();await sync()});window.addEventListener('online',sync);document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});setInterval(()=>{if(uid&&!window.hanBridge.busy())sync()},30000)}catch(e){status('クラウド接続不可：端末保存で利用できます')}}
boot();
