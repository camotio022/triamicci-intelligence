import { currentPublishedSchedule, publishedTeamToday, restaurantDay, rosterToday } from '../schedules/restaurant-today.js';
import { shiftScheduleDate } from '../schedules/five-two.js';
import { can } from '../permissions/v31-policy.js';

const clean = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[?!.]/g, '').trim().replace(/\s+/g, ' ');
const supported = new Set(['qual e meu turno amanha', 'qual e o meu turno amanha', 'qual meu turno amanha', 'meu turno amanha', 'eu trabalho amanha']);
const clock = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const hint = 'Neste teste só consigo responder sobre o seu turno. Pergunte: “Qual é meu turno amanhã?”';

/**
 * Offline pilot: no HTTP route, Meta credentials, sends, writes or model calls.
 * For a future live adapter, trust only verified inbound events and server-side
 * bindings, and reload the membership before every database lookup.
 */
export function createShiftReplyPilot({ resolveActiveBinding, loadPublishedSchedules, now = () => new Date() }) {
 return async ({from, body}) => {
  if(typeof from !== 'string' || !/^\d{8,15}$/.test(from) || typeof body !== 'string' || body.length > 240) return null;
  const binding = await resolveActiveBinding(from);
  if(!binding || binding.status !== 'active' || !binding.accountUid || !binding.unitId || !can(binding.role, 'schedule.view')) return null;
  if(!supported.has(clean(body))) return hint;
  const date = shiftScheduleDate(restaurantDay(now()), 1);
  const label = date.slice(8) + '/' + date.slice(5,7);
  const schedules = await loadPublishedSchedules({unitId:binding.unitId, period:date.slice(0,7)});
  const schedule = currentPublishedSchedule(schedules, date);
  if(!schedule) return 'Ainda não encontrei uma escala publicada para ' + label + '.';
  const identity = new Set([binding.accountUid, binding.staffId].filter(Boolean));
  const own = rosterToday(schedule,date).filter(e => identity.has(e.uid));
  if(own.length !== 1) return 'Não consegui confirmar o seu turno para ' + label + '. Confira no Mural do Triamicci.';
  const [entry] = own;
  if(entry.type === 'off' || entry.type === 'monthly_sunday') return 'Você está de folga em ' + label + '.';
  if(entry.type !== 'work') return 'Você não tem turno previsto em ' + label + '.';
  const slot = publishedTeamToday(schedule,date,'00:00').find(e=>e.uid===entry.uid);
  const shift = slot?.shift==='manha'?'Manhã':slot?.shift==='noite'?'Noite':null;
  const hours = clock(slot?.start) && clock(slot?.end) ? slot.start+' às '+slot.end : null;
  if(!hours && !shift) return 'Você está escalado em ' + label + ', mas o horário não foi informado.';
  return 'Seu turno em '+label+': '+[shift,hours].filter(Boolean).join(', ')+'.';
 };
}
