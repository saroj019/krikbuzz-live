export { User } from './User.js';
export { Match } from './Match.js';
export { Ball } from './Ball.js';
export { Prediction } from './Prediction.js';
export { ChatMessage } from './ChatMessage.js';
export { Summary } from './Summary.js';
export { Team } from './Team.js';
export { Player } from './Player.js';
export { PushSubscription } from './PushSubscription.js';

export const SEED_MATCHES = [
  {
    id: 'demo',
    title: 'India vs Australia — Live Thriller',
    team_a: 'India',
    team_b: 'Australia',
    team_a_id: null,
    team_b_id: null,
    team_a_short: 'IND',
    team_b_short: 'AUS',
    team_a_players: [],
    team_b_players: [],
    venue: 'Wankhede Stadium, Mumbai',
    format: 'T20 (5-over demo loop)',
    overs_per_innings: 5,
    mode: 'simulator',
    status: 'live',
    last_seq: 0,
    innings: 1,
    current_over: 1,
    over_started: false,
    state_json: {}
  },
  {
    id: 'eng-sa-01',
    title: 'England vs South Africa — Evening Clash',
    team_a: 'England',
    team_b: 'South Africa',
    team_a_id: null,
    team_b_id: null,
    team_a_short: 'ENG',
    team_b_short: 'SA',
    team_a_players: [],
    team_b_players: [],
    venue: "Lord's Cricket Ground, London",
    format: 'T20',
    overs_per_innings: 20,
    mode: 'simulator',
    status: 'upcoming',
    last_seq: 0,
    innings: 1,
    current_over: 1,
    over_started: false,
    state_json: {}
  }
];
