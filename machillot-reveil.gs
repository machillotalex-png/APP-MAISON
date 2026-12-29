// Machillot : tous les matins, une notification à 7 h avec les rendez-vous du jour.
// Le script lit le fichier de l'appli dans Google Drive et note le résumé dans l'agenda « Famille ».
var FICHIER = 'machillot-data.json';
var AGENDA = 'Famille';
var MARQUE = '📅 ';
var FUSEAU = 'Europe/Paris';

// À LANCER UNE FOIS (bouton « Exécuter »)
function installer() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('chaqueMatin').timeBased().everyDays(1).atHour(5).inTimezone(FUSEAU).create();
  agenda_();
  lireDonnees_(); // vérifie tout de suite que le fichier de l'appli est trouvé
  Logger.log('Installé : un résumé sera préparé chaque matin.');
}

// Pour essayer : la notification arrive environ 1 minute après
function tester() {
  var debut = new Date(Date.now() + 6 * 60000);
  var lignes = resume_(lireDonnees_(), aujourdhui_());
  creer_('Test', lignes.length ? lignes : ['Aucun rendez-vous aujourd\'hui'], debut);
}

function chaqueMatin() {
  var jour = aujourdhui_();
  var lignes = resume_(lireDonnees_(), jour);
  var debut = Utilities.parseDate(jour + ' 07:05', FUSEAU, 'yyyy-MM-dd HH:mm');
  // évite les doublons si le script est relancé
  agenda_().getEventsForDay(debut).forEach(function (e) {
    if (e.getTag('machillot') === 'resume') e.deleteEvent();
  });
  if (!lignes.length) return; // rien aujourd'hui : pas de notification
  creer_(lignes.length + ' à faire', lignes, debut);
}

function creer_(titre, lignes, debut) {
  var e = agenda_().createEvent(MARQUE + titre + ' : ' + lignes.join(' | '), debut,
    new Date(debut.getTime() + 15 * 60000), { description: lignes.join('\n') });
  e.setTag('machillot', 'resume');
  e.removeAllReminders();
  e.addPopupReminder(5); // 5 minutes avant 7 h 05 = 7 h 00
}

function aujourdhui_() { return Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM-dd'); }

function agenda_() {
  var liste = CalendarApp.getCalendarsByName(AGENDA);
  return liste.length ? liste[0] : CalendarApp.createCalendar(AGENDA, { timeZone: FUSEAU });
}

// Même choix de fichier que l'appli : celui partagé avec toi d'abord, sinon le plus ancien
function lireDonnees_() {
  var moi = Session.getEffectiveUser().getEmail();
  var it = DriveApp.getFilesByName(FICHIER), fichiers = [];
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) fichiers.push({ f: f, aMoi: f.getOwner() && f.getOwner().getEmail() === moi, cree: f.getDateCreated().getTime() });
  }
  if (!fichiers.length) throw new Error('Fichier ' + FICHIER + ' introuvable : connecte l\'appli à Google, avec ce même compte.');
  fichiers.sort(function (a, b) { if (a.aMoi !== b.aMoi) return a.aMoi ? 1 : -1; return a.cree - b.cree; });
  return JSON.parse(fichiers[0].f.getBlob().getDataAsString('UTF-8') || '{}');
}

// Ajoute n jours, ou n mois (le 31 devient le dernier jour du mois)
function plus_(date, n, enMois) {
  var p = date.split('-'), a = +p[0], m = +p[1] - 1, j = +p[2];
  var d;
  if (enMois) {
    var dernier = new Date(Date.UTC(a, m + n + 1, 0)).getUTCDate();
    d = new Date(Date.UTC(a, m + n, Math.min(j, dernier)));
  } else d = new Date(Date.UTC(a, m, j + n));
  return d.toISOString().slice(0, 10);
}

function aLieu_(e, jour) {
  if (!e.rep) return e.date === jour && !e.done;
  if ((e.skip || []).indexOf(jour) >= 0 || (e.donec || {})[jour] || (e.until && jour > e.until)) return false;
  for (var n = 0; n < 3000; n++) {
    var d = e.rep === 'week' ? plus_(e.date, 7 * n) : e.rep === '2week' ? plus_(e.date, 14 * n)
      : plus_(e.date, e.rep === 'month' ? n : 12 * n, true);
    if (d >= jour) return d === jour;
  }
  return false;
}

function resume_(data, jour) {
  var personnes = {};
  (data.kids || []).forEach(function (k) { if (!k.deleted) personnes[k.id] = k; });
  var fiches = Object.keys(personnes).map(function (id) { return personnes[id]; });
  function dansUneFiche(e) {
    return String(e.id).indexOf('anniv-') === 0 && fiches.some(function (k) {
      return k.birth && k.birth.slice(5) === e.date.slice(5) && e.title.toLowerCase().indexOf(k.name.toLowerCase()) >= 0;
    });
  }
  var lignes = (data.events || []).filter(function (e) { return !e.deleted && !dansUneFiche(e) && aLieu_(e, jour); })
    .sort(function (a, b) { return (a.time || '').localeCompare(b.time || ''); })
    .map(function (e) {
      var qui = personnes[e.child] ? ' (' + personnes[e.child].name + ')' : '';
      return (e.time ? e.time + ' ' : '') + e.title + qui;
    });
  Object.keys(personnes).forEach(function (id) {
    var k = personnes[id];
    if (!k.birth) return;
    var age = +jour.slice(0, 4) - +k.birth.slice(0, 4);
    if (age > 0 && plus_(k.birth, 12 * age, true) === jour) lignes.push('🎂 Anniversaire de ' + k.name + ' (' + age + ' an' + (age > 1 ? 's' : '') + ')');
  });
  (data.bcfg || []).forEach(function (t) {
    if (t.kind !== 'task' || t.deleted || t.done || (t.due && t.due > jour) || !t.due) return;
    var qui = personnes[t.who] ? ' (' + personnes[t.who].name + ')' : '';
    lignes.push('✅ ' + t.n + qui);
  });
  return lignes;
}
