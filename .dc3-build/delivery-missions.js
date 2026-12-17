import {AIRPORT, AIRPORT_APRONS, CLOUDREST_HANGAR_02, SECOND_AIRPORT, SOUTH_STRIP, runwayAt} from './flight.js';
import {flightChallenges} from './flight-challenges.js';
import {createFlightScorecard} from './flight-scorecard.js';

const DELIVERY_POINTS = 60;
const BONUS_POINTS = 20;
const SMOOTH_SINK = 350 / 196.85;
const CENTERLINE_MARGIN = 6;
const SHORT_ROLLOUT = 145;
const BAY_RADIUS = 10;
const parking = AIRPORT_APRONS.slice(1);

export const deliveryMissions = [
  {
    id: 'mail',
    title: 'Ridgeview Mail Run',
    thumbnail: 'mail-v2.png',
    description: 'Fly the morning mail from Cloudrest to Ridgeview and park beside the post office truck.',
    airport: SECOND_AIRPORT,
    intro: 'The morning mail is loaded at Cloudrest. Take off, follow the valley north to Ridgeview, then taxi to the marked bay beside the white post office truck.',
    truck: { x: parking[0].x + 34, z: parking[0].z - 44 },
    bay: { x: parking[0].x + 18, z: parking[0].z - 44 },
    bonus: 'Centerline touchdown',
    bonusRule: 'Touch down within 6 m of the runway centerline.',
    documentTitle: 'Mail delivery card',
    reference: 'RV-001',
    cargo: [['1', 'Sealed mail sack'], ['1', 'Parcel crate']],
    recipient: 'Ridgeview Post Office'
  },
  {
    id: 'supplies',
    title: 'Southdell Supplies',
    thumbnail: 'supplies-v2.png',
    description: 'Land on Southdell\u2019s dirt strip at sunrise and deliver supplies to the truck on the west apron.',
    airport: SOUTH_STRIP,
    scenery: 'sunrise',
    intro: 'You’re airborne northeast of Southdell at sunrise with supplies for the village. Find the dirt strip and turn onto final, then land and taxi to the marked bay beside the red delivery truck on the west apron.',
    truck: { x: parking[1].x - 8, z: parking[1].z + 21 },
    bay: { x: parking[1].x + 7, z: parking[1].z + 21 },
    bonus: 'Short-field landing',
    bonusRule: 'Touch down in the first third of the strip and stop on the runway within 145 m of touchdown.',
    approach: { eastOffset: 650, zOffset: -4000, altitude: 185, speed: 34, heading: 170 * Math.PI / 180 },
    documentTitle: 'Delivered invoice',
    reference: 'SD-014',
    cargo: [['4', 'Crates of farm supplies'], ['2', 'Boxes of workshop parts']],
    recipient: 'Southdell General Store',
    signature: 'Ellis Ward',
    signerRole: 'Southdell receiving clerk'
  },
  {
    id: 'home',
    title: 'Last Flight Home',
    thumbnail: 'home-v2.png',
    description: 'Fly a passenger across the river to Cloudrest at night, then taxi into the lit hangar.',
    airport: AIRPORT,
    scenery: 'night',
    intro: 'Your passenger, Nora, is headed home to Cloudrest. You’re airborne southeast of town, across the river. Cross toward the beacon, land at Cloudrest, then follow the taxiway to Hangar 02. A red pickup is waiting by the wall. Taxi through the doors and stop in the marked bay.',
    bay: CLOUDREST_HANGAR_02,
    hangar: CLOUDREST_HANGAR_02,
    bonus: 'Centerline touchdown',
    bonusRule: 'Touch down within 6 m of the runway centerline.',
    approach: { eastOffset: 1800, zOffset: 3450, altitude: 255, speed: 34, heading: -30 * Math.PI / 180 },
    documentTitle: 'A note from your passenger',
    letter: 'Thank you for getting me home tonight. When the Cloudrest lights came into view across the river, I knew there would still be a light on in my kitchen. I’m glad you were the one flying.',
    signature: 'Nora Bennett'
  }
];

function firstThird(airport, touchdown) {
  const direction = -Math.sign(Math.cos(touchdown.heading));
  const threshold = airport.z - direction * airport.length / 2;
  return (touchdown.z - threshold) * direction <= airport.length / 3;
}

export function createDeliveryRun(mission) {
  let observedLandings = 0;
  let touchdown = null;
  let shortRollout = false;
  let rolloutEnded = false;
  let stopDistance = null;
  let result = null;
  let previousGround = null;
  let enteredHangar = false;

  return {
    mission,
    get landed() { return touchdown !== null; },
    update(state) {
      if (result || state.mode !== 'playing' || state.paused) return null;
      const { airport, bay } = mission;
      if (state.landings !== observedLandings) {
        observedLandings = state.landings;
        touchdown = state.landingAirport === airport.id ? state.touchdown : null;
        shortRollout = false;
        rolloutEnded = false;
        stopDistance = null;
        previousGround = null;
        enteredHangar = false;
      }
      if (!touchdown) return null;
      if (!state.onGround) {
        touchdown = null;
        return null;
      }

      const stopped = state.groundSpeed <= 0.1;
      if (mission.id === 'supplies' && !rolloutEnded) {
        const onStrip = runwayAt(state.x, state.z) === airport;
        if (!onStrip || stopped) {
          rolloutEnded = true;
          if (onStrip) {
            stopDistance = Math.hypot(state.x - touchdown.x, state.z - touchdown.z);
            shortRollout = stopDistance <= SHORT_ROLLOUT && firstThird(airport, touchdown);
          }
        }
      }

      const {hangar} = mission;
      if (hangar) {
        const entranceX = hangar.x + hangar.doorOffset;
        if (state.x > entranceX || state.x < hangar.x - hangar.doorOffset || Math.abs(state.z - hangar.z) >= hangar.depth / 2) {
          enteredHangar = false;
        } else if (previousGround && previousGround.x > entranceX) {
          const fraction = (previousGround.x - entranceX) / (previousGround.x - state.x);
          const crossingZ = previousGround.z + fraction * (state.z - previousGround.z);
          enteredHangar = Math.abs(crossingZ - hangar.z) < hangar.doorHalfWidth;
        }
        previousGround = {x: state.x, z: state.z};
      }
      if (!stopped || (hangar && !enteredHangar) || Math.hypot(state.x - bay.x, state.z - bay.z) > BAY_RADIUS) return null;
      const centerlineError = Math.abs(touchdown.x - airport.x);
      const rows = [
        { label: hangar ? 'Passenger home' : 'Delivery completed', points: DELIVERY_POINTS, max: DELIVERY_POINTS },
        { label: 'Smooth touchdown', points: touchdown.sink <= SMOOTH_SINK ? BONUS_POINTS : 0, max: BONUS_POINTS },
        { label: mission.bonus, points: (mission.id === 'supplies' ? shortRollout : centerlineError <= CENTERLINE_MARGIN) ? BONUS_POINTS : 0, max: BONUS_POINTS }
      ];
      result = { rows, score: rows.reduce((sum, row) => sum + row.points, 0), time: state.time,
        distance: state.distance, sink: touchdown.sink, centerlineError, stopDistance };
      return result;
    }
  };
}

export function createDeliveryMenu({onStart, onHome}) {
  const dialog = document.getElementById('delivery-dialog');
  const menu = document.getElementById('delivery-menu');
  const briefing = document.getElementById('delivery-briefing');
  const receipt = document.getElementById('delivery-receipt');
  const scorecard = document.getElementById('flight-scorecard');
  const scorecardGames = document.getElementById('flight-scorecard-games');
  const title = document.getElementById('delivery-title');
  const actions = document.getElementById('delivery-actions');
  const games = [...deliveryMissions, ...flightChallenges];
  const personalScores = createFlightScorecard();
  let chosen;
  let view;
  let scorecardBack;

  function action(label, callback, primary = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = primary ? 'delivery-action delivery-action-primary' : 'delivery-action';
    button.textContent = label;
    button.addEventListener('click', callback);
    return button;
  }
  function display(next, label) {
    view = next;
    title.textContent = label;
    menu.hidden = next !== 'menu';
    briefing.hidden = next !== 'briefing';
    receipt.hidden = next !== 'receipt';
    scorecard.hidden = next !== 'scorecard';
    dialog.dataset.paper = next === 'receipt' ? chosen.id : '';
    if (!dialog.open) dialog.showModal();
    title.focus({preventScroll:true});
    dialog.scrollTop = 0;
  }
  function start() {
    dialog.close();
    onStart(chosen);
    document.getElementById('world').focus();
  }
  function showBriefing(mission) {
    chosen = mission;
    document.getElementById('delivery-intro').textContent = mission.intro;
    document.getElementById('delivery-goal').textContent = mission.goal ?? (mission.hangar
      ? '60 pts · Land at Cloudrest, taxi through the doors of Hangar 02, and stop inside.'
      : '60 pts · Land at the destination and stop in the marked bay.');
    document.getElementById('delivery-bonus').textContent = mission.challenge ? mission.bonusRule : `20 pts · ${mission.bonusRule}`;
    actions.replaceChildren(action(mission.challenge ? 'Start challenge' : 'Start mission', start, true), action('Back', showMenu));
    display('briefing', mission.title);
  }
  function showMenu() {
    actions.replaceChildren(action('Back', () => dialog.close()));
    display('menu', 'Challenges');
  }
  function scoreRows(rows) {
    return rows.map(({label, points, max}) => {
      const item = document.createElement('li');
      const value = document.createElement('strong');
      value.textContent = `${points} / ${max}`;
      item.append(label, value);
      return item;
    });
  }
  function showScorecard(onBack) {
    scorecardBack = onBack;
    let completed = 0;
    const entries = games.map(game => {
      const best = personalScores.bestFor(game.id);
      const card = document.createElement('li');
      const heading = document.createElement(best ? 'summary' : 'div');
      heading.className = 'flight-scorecard-heading';
      const name = document.createElement('h3');
      name.textContent = game.title;
      heading.append(name);
      const status = document.createElement('p');
      status.className = 'flight-scorecard-status';
      if (best) {
        status.textContent = best.completed ? 'Completed' : 'Partial completion';
        if (best.completed) completed++;
        const details = document.createElement('details');
        const total = document.createElement('strong');
        total.textContent = `${best.score} / 100`;
        heading.append(total);
        const skills = document.createElement('ul');
        skills.className = 'delivery-points';
        skills.setAttribute('aria-label', 'Skill points');
        skills.append(...scoreRows(best.rows));
        details.append(heading, status, skills);
        card.append(details);
      } else {
        status.textContent = 'Not completed';
        card.append(heading, status);
      }
      return card;
    });
    document.getElementById('flight-scorecard-progress').textContent = `${completed} of ${games.length} challenges completed · Best scores`;
    scorecardGames.replaceChildren(...entries);
    actions.replaceChildren(action('Back', onBack));
    display('scorecard', 'My Scorecard');
  }
  const scorecardButton = action('My Scorecard', () => showScorecard(showMenu));
  scorecardButton.classList.add('flight-scorecard-open');
  menu.append(scorecardButton);
  for (const mission of games) {
    const button = action(mission.title, () => showBriefing(mission));
    button.classList.add('delivery-choice');
    const icon = document.createElement('img');
    icon.className = 'delivery-choice-icon';
    icon.src = 'assets/missions/' + (mission.thumbnail ?? mission.id + '.png');
    icon.alt = '';
    icon.width = 360;
    icon.height = 225;
    const text = document.createElement('span');
    const description = document.createElement('span');
    description.className = 'delivery-choice-description';
    description.id = 'mission-description-' + mission.id;
    description.textContent = mission.description;
    button.setAttribute('aria-label', mission.title);
    button.setAttribute('aria-describedby', description.id);
    text.append(mission.title, description);
    button.replaceChildren(icon, text);
    menu.append(button);
  }
  dialog.addEventListener('cancel', event => {
    if (view === 'menu') return;
    event.preventDefault();
    if (view === 'briefing') showMenu();
    if (view === 'scorecard') scorecardBack();
  });
  function showReceipt(mission, result) {
    chosen = mission;
    const put = (id, value) => { document.getElementById(id).textContent = value; };
    put('delivery-reference', mission.reference || '');
    put('delivery-recipient', mission.recipient || '');
    put('delivery-letter-text', mission.letter || '');
    put('delivery-letter-signature', mission.letter ? mission.signature : '');
    document.getElementById('delivery-letter').hidden = !mission.letter;
    document.getElementById('delivery-document-header').hidden = !mission.recipient;
    document.getElementById('delivery-manifest').hidden = !mission.cargo?.length;
    put('delivery-score', `${result.score} / 100`);
    const seconds = Math.floor(result.time);
    const summary = `${Math.floor(seconds / 60)}m ${seconds % 60}s · ${(result.distance / 1000).toFixed(1)} km flown`;
    put('delivery-summary', mission.challenge ? summary : `${summary} · ${Math.round(result.sink * 196.85)} ft/min at touchdown`);
    put('delivery-landing-detail', mission.challenge ? result.detail : mission.id === 'supplies'
      ? result.stopDistance === null ? 'No full stop recorded on the strip.' : `Runway stopping distance: ${Math.round(result.stopDistance)} m.`
      : `Touchdown: ${result.centerlineError.toFixed(1)} m from centerline.`);
    put('delivery-signature', mission.signature || '');
    put('delivery-signer-role', mission.signerRole || '');
    document.getElementById('delivery-signoff').hidden = !mission.signature || Boolean(mission.letter);
    const cargo = (mission.cargo || []).map(([quantity, description]) => {
      const row = document.createElement('tr');
      for (const value of [description, quantity]) row.insertCell().textContent = value;
      return row;
    });
    document.getElementById('delivery-cargo').replaceChildren(...cargo);
    document.getElementById('delivery-points').replaceChildren(...scoreRows(result.rows));
    actions.replaceChildren(action('Fly again', start, true), action('My Scorecard', () => showScorecard(() => showReceipt(mission, result))), action('Challenges', () => {
      dialog.close();
      onHome(true);
    }), action('Start screen', () => {
      dialog.close();
      onHome(false);
    }));
    display('receipt', mission.documentTitle);
  }
  return { dialog, showMenu, showReceipt, recordScore: personalScores.record };
}

