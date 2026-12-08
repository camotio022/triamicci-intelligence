import React,{useState} from 'react';
import Production from './Production.jsx';
import Production48 from './Production48.jsx';

export default function ProductionRoute(props){
 const [catalog,setCatalog]=useState(null);
 return catalog?<Production48 {...props} initialCatalog={catalog}/>:<Production {...props} onWorkflow={setCatalog}/>;
}
