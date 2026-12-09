import {getApiScope} from './api-fetch.js';
import {requestJson} from './api-client.js';
import {sessionAuth} from './firebase.js';
import {createCatalogReferenceLoader,createProductionWorkspaceLoader} from './catalog-reference-cache.js';
export const canUseCatalogReference=()=>Boolean(!sessionAuth.currentUser?.terminalSessionId&&getApiScope());
const storage={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)};
export const loadCatalogReference=createCatalogReferenceLoader({
 scope:()=>canUseCatalogReference()?getApiScope():'',
 read:query=>requestJson('/api/products/manage',{action:'catalogReference',...query}),
 legacy:()=>requestJson('/api/products/manage',{action:'list'}),storage
});

// Production's editor needs reference data, not inventory balances.
export const loadProductionWorkspace=createProductionWorkspaceLoader({canUseReference:canUseCatalogReference,loadReference:loadCatalogReference});
