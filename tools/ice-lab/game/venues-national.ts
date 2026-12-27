// Nine authored presentation venues beside the original catalogue. All use the same physical rink.
import type { Venue, Lighting } from "./venues.ts";
import type { VenueAcoustics } from "./soundscape.ts";
const rows:readonly (readonly [string,string,string,boolean,Lighting,string,string,string])[]=[
 ["winter-palace","Winter Palace","Ice columns, warm stone arches and a pale vaulted ceiling.",false,"gala","182b45","b6daed","f5d8ad"],
 ["harbor-light","Harbor Light","A sheltered dock rink, lanterns and a quiet dark sea.",true,"night","0c2035","8bb7d0","f1c28d"],
 ["glasshouse","The Glasshouse","Steel ribs, frosted glass and evergreen winter gardens.",false,"day","607c8d","b8dad1","f4e8bd"],
 ["rooftop-dusk","Rooftop at Dusk","A city above the evening haze, beside a warm timber deck.",true,"dusk","3a3559","c6a6c7","f4ad87"],
 ["ice-cathedral","Ice Cathedral","Blue ice buttresses and tall coloured windows.",false,"gala","172c50","aecce6","d4baff"],
 ["observatory","The Observatory","An open mountain terrace under a deep field of stars.",true,"night","081426","86a5c3","b3cfe8"],
 ["heritage-rink","Heritage Rink","Snowy timber houses around a village practice sheet.",true,"dawn","4a596c","c4d5df","f3cea0"],
 ["nationals-hall","Nationals Hall","A clear broadcast sheet framed by navy, silver and gold.",false,"broadcast","121e32","c7d8f0","f2e8d2"],
 ["black-ice","The Ice Remembers","A midnight lake frozen black. Every edge you skate stays lit.",true,"night","04070f","6f93c4","c4d8ff"],
];
export const NATIONAL_VENUES:readonly Venue[]=rows.map(([id,name,description,outdoor,lighting,sky,ambient,key])=>({
 id,pack:id,name,description,outdoor,lighting,crowd:id==="nationals-hall"?.94:outdoor?0:.28,
 banner:outdoor?"":name.toUpperCase(),fascia:"EDGEWORK NATIONALS     /     EDGEWORK NATIONALS",
 kissAndCry:id==="nationals-hall",judges:id==="nationals-hall",
 light:{sky,ambient,ambientScale:.8,fog:sky,fogScale:.4,key,keyScale:.85,fixtures:outdoor?0:.45,
 fixtureColor:key,fixtureScale:.75,exposure:1,wash:[],stringLights:id==="black-ice"?0:outdoor?.35:0},
}));
export const NATIONAL_ACOUSTICS:Readonly<Record<string,VenueAcoustics>>=Object.fromEntries(NATIONAL_VENUES.map(v=>[v.id,{
 id:v.id,reverbTailSec:v.outdoor?.4:v.id==="ice-cathedral"?3.8:2.1,reverbWet:v.outdoor?.08:.3,crowdCapacity:v.crowd,homeWarmth:.35,
}]));
