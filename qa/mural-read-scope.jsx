import React from 'react';
import {createRoot} from 'react-dom/client';
import TeamMural from '../src/TeamMural.jsx';
import '../src/styles.css';
const role=new URLSearchParams(location.search).get('role')||'auxiliar';
createRoot(document.getElementById('root')).render(<TeamMural membership={{role,unitId:'demo',status:'active'}} onOpenDraft={id=>{window.qaDraft=id}}/>);
