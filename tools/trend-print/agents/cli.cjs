'use strict';
const fs=require('node:fs');
const {run}=require('./supervisor.cjs');
const {load}=require('./rulebook.cjs');
const args=process.argv.slice(2);
if(args.length!==2){console.error('Usage: node cli.cjs <order-context.json> <private-rulebook.json>');process.exit(2);}
try {
 const orderContext=JSON.parse(fs.readFileSync(args[0],'utf8'));
 console.log(JSON.stringify(run(orderContext,{rulebook:load(args[1])}),null,2));
}catch(e){console.error('Invalid input or unavailable role: '+e.message);process.exit(1);}
