import React,{useCallback,useState} from 'react';
import Production from './Production.jsx';
import Production48 from './Production48.jsx';

export default function ProductionRoute(props){
 const [legacy,setLegacy]=useState(false);
 const useLegacy=useCallback(()=>setLegacy(true),[]);
 const scope=props.membership.unitId+':'+props.membership.role;
 return legacy?<Production key={scope} {...props}/>:<Production48 key={scope} {...props} onLegacy={useLegacy}/>;
}
