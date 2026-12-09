import {randomUUID} from 'node:crypto';
export const preparationCursorRef=unit=>unit.collection('syncState').doc('preparations');
export const preparationCursor=snapshot=>snapshot.data()?.revision||'initial';
// Retain the immediate predecessor. A missed update or unknown cursor causes a
// complete, authorized recipe snapshot; clients never infer a delta in a gap.
export function writePreparationCursor(tx,unit,before,recipeId,wasActive){
 const revision=randomUUID();
 tx.set(preparationCursorRef(unit),{revision,previous:preparationCursor(before),recipeId,wasActive});
 return revision;
}
