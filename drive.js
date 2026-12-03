import {normalizeData, fresh} from './core.js';
export const FILE='sub-tracker-data.json';
export const SCOPE='https://www.googleapis.com/auth/drive.appdata';
const base='https://www.googleapis.com/drive/v3';
const upload='https://www.googleapis.com/upload/drive/v3';
const queries=(url,params)=>url+'?'+new URLSearchParams(params);
export async function driveRequest(url, token, options={}, fetcher=fetch){
 const {headers={},...rest}=options;
 const r=await fetcher(url,{...rest,cache:'no-store',credentials:'omit',headers:{Authorization:'Bearer '+token,...headers}});
 if(!r.ok){
  const payload=await r.json().catch(()=>({}));
  const reason=payload?.error?.errors?.[0]?.reason;
  const msg=r.status===401?'Google 授權已到期，請重新連接。':
   r.status===403?'Google 拒絕存取。請檢查 Drive API、測試帳號與授權範圍。'+(reason?'（'+reason+'）':''):
   'Google Drive 暫時無法完成要求（'+r.status+'）。';
  throw Object.assign(new Error(msg),{status:r.status});
 }
 return r.json();
}
export function createDrive({fetcher=fetch}={}){
 let access='', expires=0, expirationTimer, generation=0, opening=false;
 const authorized=()=>!!access&&Date.now()<expires;
 function disconnect(){
  generation++;opening=false;access='';expires=0;clearTimeout(expirationTimer);
 }
 function connect(clientId,{ready,change,error}){
  if(opening)return;
  const google=globalThis.google?.accounts?.oauth2;
  if(!google){error('Google 授權元件尚未載入，請確認網路後再試。');return;}
  disconnect();
  const run=generation;opening=true;
  const failed=message=>{if(run!==generation)return;disconnect();error(message);};
  try{
   const client=google.initTokenClient({
    client_id:clientId,scope:SCOPE,include_granted_scopes:false,
    callback:async response=>{
     if(run!==generation)return;
     if(response.error||!response.access_token)return failed('未取得 Google 授權，請確認 Client ID、網站來源和帳號。');
     if(!google.hasGrantedAllScopes(response,SCOPE))return failed('沒有取得 Drive 應用程式資料的權限。');
     access=response.access_token;
     const lifetime=Math.max(1,Number(response.expires_in)||3600);
     expires=Date.now()+lifetime*1000;
     expirationTimer=setTimeout(()=>{disconnect();change('未連線','Google 授權已到期，資料仍儲存在本機。請點按鈕重新連接。');},lifetime*1000);
     try{
      const data=await request(queries(base+'/about',{fields:'user(permissionId,emailAddress)'}));
      if(run!==generation)return;
      if(!data.user?.permissionId)return failed('無法確認目前 Google 帳號，未上傳任何資料。');
      opening=false;await ready(data.user);
     }catch(e){failed(e.message);}
    },
    error_callback:e=>failed(e.type==='popup_closed'?'Google 授權視窗已關閉。':'無法開啟 Google 授權視窗，請允許彈出式視窗再試。')
   });
   change('連線中','在 Google 視窗選擇自己的帳號。');
   client.requestAccessToken({prompt:'select_account'});
  }catch(e){failed('無法啟動 Google 授權。請確認網站是 HTTPS 或 localhost。');}
 }
 function request(url,opts={}){
  if(!authorized())return Promise.reject(Object.assign(new Error('請先連接 Google 雲端。'),{status:401}));
  return driveRequest(url,access,opts,fetcher);
 }
 async function read(){
  let token, files=[];
  do{
   const result=await request(queries(base+'/files',{
    spaces:'appDataFolder',q:"name = '"+FILE+"' and trashed = false",fields:'nextPageToken,files(id,modifiedTime)',pageSize:'100',...(token?{pageToken:token}:{})
   }));
   files.push(...(result.files??[]));token=result.nextPageToken;
  }while(token);
  if(!files.length)return null;
  const candidates=await Promise.all(files.map(async f=>({...f,data:normalizeData(await request(queries(base+'/files/'+encodeURIComponent(f.id),{alt:'media'})))})));
  return candidates.sort((a,b)=>b.data.updatedAt.localeCompare(a.data.updatedAt)||a.id.localeCompare(b.id))[0];
 }
 async function write(data,id){
  if(id)return request(queries(upload+'/files/'+encodeURIComponent(id),{uploadType:'media',fields:'id,modifiedTime'}),{
   method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  const boundary='sub_tracker_'+globalThis.crypto.randomUUID();
  const body=[
   '--'+boundary,'Content-Type: application/json; charset=UTF-8','',
   JSON.stringify({name:FILE,mimeType:'application/json',parents:['appDataFolder']}),
   '--'+boundary,'Content-Type: application/json; charset=UTF-8','',JSON.stringify(data),'--'+boundary+'--',''
  ].join('\r\n');
  return request(queries(upload+'/files',{uploadType:'multipart',fields:'id,modifiedTime'}),{
   method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body
  });
 }
 return {authorized,connect,disconnect,read,write,generation:()=>generation};
}
export function syncChoice(local,remote,pending){
 if(!remote)return 'push';
 if(remote.updatedAt>local.updatedAt)return pending?'backup-pull':'pull';
 if(remote.updatedAt<local.updatedAt)return 'push';
 if(JSON.stringify(local)===JSON.stringify(remote))return 'same';
 return local.updatedAt===fresh().updatedAt?'pull':'backup-pull';
}

