// Ready-made skill paths: a first stage of tiny steps, each small enough for
// one short practice away from the screen, and a next stage offered once the
// first is done. Made by hand, kept in the app, nothing looked up online.
// They're a start, not a course: every step can be changed, split or removed.
import type { IconName } from '../../ui/bits';

export type PathGroup = 'Music' | 'Making' | 'Moving' | 'Outdoors' | 'Mind' | 'Kitchen' | 'Everyday';

export interface SkillPath {
  id: string;
  name: string;
  group: PathGroup;
  icon: IconName;
  /** Names that should get this path when typed ("ukulele" gets guitar). */
  match: RegExp;
  steps: string[];
  /** The next stage, offered when every step is done. */
  next: string[];
}

export const PATH_GROUPS: { group: PathGroup; icon: IconName }[] = [
  { group: 'Moving', icon: 'Activity' },
  { group: 'Outdoors', icon: 'Trees' },
  { group: 'Music', icon: 'Sparkles' },
  { group: 'Making', icon: 'Pencil' },
  { group: 'Mind', icon: 'Book' },
  { group: 'Kitchen', icon: 'ChefHat' },
  { group: 'Everyday', icon: 'Wand' },
];

export const SKILL_PATHS: SkillPath[] = [
  // ---------- Music ----------
  {
    id: 'guitar', name: 'Guitar', group: 'Music', icon: 'Sparkles', match: /guitar|ukulele|bass/i,
    steps: [
      'Tune it with a tuner',
      'Hold one easy chord (E minor) for a minute',
      'Learn a second chord (C or G)',
      'Switch between the two chords, slowly, ten times',
      'Strum down four times on each chord',
      'Add a third chord',
      'Play the three chords in a loop for five minutes',
      'Pick one easy song that uses them and play the first line',
    ],
    next: [
      'Play the whole verse of that song, slowly',
      'Learn a down-up strum and use it on the loop',
      'Learn a fourth chord (D or A minor)',
      'Play the chorus too',
      'Play the song start to finish, mistakes and all',
      'Play it for one person',
    ],
  },
  {
    id: 'piano', name: 'Piano', group: 'Music', icon: 'Sparkles', match: /piano|keyboard|keys/i,
    steps: [
      'Find middle C and play C to G with your right hand',
      'Play the same five notes with your left hand',
      'Play a C major chord with each hand',
      'Play C, F and G chords in a loop',
      'Learn the first line of one simple tune',
      'Play that line with both hands, slowly',
    ],
    next: [
      'Learn the second line of the tune',
      'Play the C major scale with the right hand, one octave',
      'Play the scale with the left hand',
      'Play the tune with chords under it',
      'Play the whole tune without stopping',
      'Pick the next tune, one step harder',
    ],
  },
  {
    id: 'singing', name: 'Singing', group: 'Music', icon: 'Sparkles', match: /sing|voice|choir/i,
    steps: [
      'Hum one note for as long as is comfortable',
      'Sing up five notes and back down',
      'Sing the first line of a song you love',
      'Record yourself once and listen back, kindly',
      'Sing the whole chorus',
    ],
    next: [
      'Breathe in for four, sing one note for eight',
      'Sing the chorus a little louder, without pushing',
      'Learn the verse by heart',
      'Sing the whole song standing up',
      'Look up a choir or open singing night near you',
    ],
  },
  {
    id: 'drums', name: 'Drums and rhythm', group: 'Music', icon: 'Sparkles', match: /drum|rhythm|percussion|cajon/i,
    steps: [
      'Tap a steady beat on your knees, one to four, for two minutes',
      'Right hand on every beat, left hand on 2 and 4',
      'Add a foot tap on 1 and 3',
      'Do it along with a song you like',
      'Count out loud while you play, slowly',
      'Play the pattern for five minutes without losing it',
    ],
    next: [
      'Double the right hand: eight taps a bar',
      'Add one little fill at the end of every fourth bar',
      'Play along with a faster song',
      'Learn the beat of one song by heart',
      'Find a real drum kit or a cajón to try',
    ],
  },
  {
    id: 'harmonica', name: 'Harmonica', group: 'Music', icon: 'Sparkles', match: /harmonica|mouth organ/i,
    steps: [
      'Breathe in and out through holes 1 to 4 together',
      'Play one clean single note on hole 4',
      'Play holes 4, 5 and 6, blow and draw',
      'Play a simple scale up from hole 4',
      'Play the first line of one easy tune',
    ],
    next: [
      'Play the whole tune',
      'Try a train rhythm: draw, draw, blow, blow',
      'Play softly, then loudly, on one note',
      'Learn a second tune by ear',
      'Play outside on a bench',
    ],
  },

  // ---------- Making ----------
  {
    id: 'watercolor', name: 'Watercolor', group: 'Making', icon: 'Pencil', match: /water.?colou?r|paint/i,
    steps: [
      'Paint a strip that fades from dark to light',
      'Paint three blobs and let two colors bleed into each other',
      'Mix a brown and a grey from three colors',
      'Paint a simple sky: blue on top, fading down',
      'Paint one fruit from your kitchen',
      'Paint the same fruit again, with a shadow',
    ],
    next: [
      'Paint a tree with only three brush marks',
      'Paint a small landscape, the size of a postcard',
      'Paint outside for twenty minutes',
      'Paint the same view at a different time of day',
      'Send one as a real postcard',
    ],
  },
  {
    id: 'drawing', name: 'Drawing', group: 'Making', icon: 'Pencil', match: /draw|sketch|\bart\b|doodl/i,
    steps: [
      'Draw ten circles and ten straight lines, freehand',
      'Draw a cup from your kitchen, five minutes, no rubbing out',
      'Draw the same cup again and spot one thing that got better',
      'Shade a ball: one light side, one dark side',
      'Draw your hand, quick and messy',
      'Draw something outside, sitting on a bench',
    ],
    next: [
      'Draw a chair from three sides',
      'Draw a face from a mirror, ten minutes',
      'Draw a street corner in simple boxes',
      'Draw five people quickly, one minute each, in a café or park',
      'Fill one page of a small sketchbook',
      'Draw the same view you did on day one, and compare',
    ],
  },
  {
    id: 'photography', name: 'Photography', group: 'Making', icon: 'Camera', match: /photo|camera/i,
    steps: [
      'Take ten photos of one thing from different sides',
      'Take a photo with the subject off center',
      'Take three photos in the golden hour',
      'Take a photo of a shop window or a street',
      'Pick your one favorite photo of the week',
    ],
    next: [
      'Take a photo where a line leads into the picture',
      'Take five photos using only shadows',
      'Take a portrait of someone, with their yes',
      'Go out for one hour and come back with three keepers',
      'Print one photo and put it up',
    ],
  },
  {
    id: 'sewing', name: 'Sewing and mending', group: 'Making', icon: 'Wand', match: /sew|mend|stitch|darn/i,
    steps: [
      'Thread a needle and tie a knot at the end',
      'Sew a straight running stitch on a scrap of cloth',
      'Sew a button back on something',
      'Sew a backstitch line, small and even',
      'Fix one small hole or loose hem',
    ],
    next: [
      'Darn a sock',
      'Hem a pair of trousers by hand',
      'Sew a small bag from an old shirt',
      'Patch a knee or an elbow',
      'Ask someone if they have something that needs fixing',
    ],
  },
  {
    id: 'knitting', name: 'Knitting or crochet', group: 'Making', icon: 'Wand', match: /knit|crochet/i,
    steps: [
      'Get the yarn and the right needle or hook',
      'Learn the first stitch and make a row of ten',
      'Make three rows',
      'Learn the second stitch',
      'Make a small square',
    ],
    next: [
      'Make a second square and join the two',
      'Make a strip long enough for a bookmark',
      'Learn to finish off neatly',
      'Start a simple scarf',
      'Knit or crochet at a café or a club',
    ],
  },
  {
    id: 'origami', name: 'Origami', group: 'Making', icon: 'Wand', match: /origami|paper.?fold/i,
    steps: [
      'Fold a square from a normal sheet of paper',
      'Fold a paper cup',
      'Fold a simple boat',
      'Fold a jumping frog',
      'Fold a crane, slowly, from a paper diagram',
    ],
    next: [
      'Fold a crane from memory',
      'Fold a box with a lid',
      'Fold a flower',
      'Fold three cranes and give them away',
      'Fold a crane from a small square, half the size',
    ],
  },
  {
    id: 'handwriting', name: 'Handwriting and lettering', group: 'Making', icon: 'Pencil', match: /handwrit|calligraph|letter(ing)?\b/i,
    steps: [
      'Write one line of the alphabet slowly, small letters',
      'Write it again, keeping all letters the same height',
      'Write ten o’s and ten l’s, evenly spaced',
      'Copy a short quote in your neatest writing',
      'Write a short note by hand to someone',
    ],
    next: [
      'Try thick down-strokes and thin up-strokes with a felt pen',
      'Write the capitals in that style',
      'Letter one word big, like a sign',
      'Make a card for someone with lettering on it',
      'Write a whole letter by hand and post it',
    ],
  },
  {
    id: 'whittling', name: 'Whittling', group: 'Making', icon: 'Wand', match: /whittl|wood.?carv|woodwork|carving/i,
    steps: [
      'Learn the safe knife grips, pushing away from you',
      'Peel the bark off a stick in long strokes',
      'Carve a point on the stick, slowly',
      'Carve a flat side and a smooth end',
      'Carve a simple wooden spoon shape in soft wood',
    ],
    next: [
      'Hollow the spoon a little with a hook knife or a gouge',
      'Sand it smooth',
      'Oil it with food-safe oil',
      'Carve a small animal from a block',
      'Carve outdoors on a bench',
    ],
  },

  // ---------- Moving ----------
  {
    id: 'running', name: 'Running', group: 'Moving', icon: 'Walk', match: /\brun|jog|5k/i,
    steps: [
      'Walk ten minutes, run one minute, walk again',
      'Run one minute, walk two, three times',
      'Run two minutes, walk two, three times',
      'Run three minutes, walk one, four times',
      'Run five minutes without stopping',
      'Run ten minutes without stopping',
    ],
    next: [
      'Run fifteen minutes',
      'Run twenty minutes at an easy, chatty pace',
      'Run a new route',
      'Run twenty-five minutes',
      'Run thirty minutes: that’s about 5 km for many people',
      'Look up a free weekly 5 km run near you',
    ],
  },
  {
    id: 'yoga', name: 'Yoga and stretching', group: 'Moving', icon: 'Stretching', match: /yoga|stretch|flexib|mobility/i,
    steps: [
      'Breathe slowly for two minutes, sitting on the floor',
      'Hold a forward fold for thirty seconds, knees soft',
      'Do five slow cat-cows on hands and knees',
      'Hold downward dog for three breaths',
      'Do child’s pose, then a gentle twist on each side',
      'Put the five together into a ten-minute flow',
    ],
    next: [
      'Add a lunge on each side to the flow',
      'Try one balance: tree pose, both sides',
      'Do the flow outside on grass',
      'Hold each pose a little longer',
      'Try one beginner class in real life',
    ],
  },
  {
    id: 'strength', name: 'Strength at home', group: 'Moving', icon: 'Activity', match: /push.?up|pull.?up|strength|fitness|squat|calisthen|muscle/i,
    steps: [
      'Do five easy reps against a wall or on your knees',
      'Do two sets of five, with a rest between',
      'Hold the hardest position for ten seconds',
      'Do three sets of five',
      'Try one rep of the harder version',
    ],
    next: [
      'Add ten squats to every practice',
      'Do three sets of eight',
      'Hold a plank for twenty seconds',
      'Do one full push-up, as slow as you can',
      'Do three sets of the harder version',
    ],
  },
  {
    id: 'swimming', name: 'Swimming', group: 'Moving', icon: 'Activity', match: /swim/i,
    steps: [
      'Go to a pool with a lifeguard and get in, that’s the step',
      'Blow bubbles with your face in the water, ten times',
      'Float on your back, holding the side',
      'Kick across the width holding a float',
      'Swim one width any way you can',
    ],
    next: [
      'Swim one length, resting at the end',
      'Practice breathing to the side, five times',
      'Swim two lengths',
      'Swim four lengths with rests',
      'Swim for fifteen minutes without counting',
    ],
  },
  {
    id: 'cycling', name: 'Cycling', group: 'Moving', icon: 'Bike', match: /cycl|bike|bicycle/i,
    steps: [
      'Pump the tyres and check the brakes',
      'Ride ten minutes on a quiet street or path',
      'Practice looking over your shoulder while riding straight',
      'Practice signaling with one hand',
      'Ride to a shop instead of walking',
    ],
    next: [
      'Ride thirty minutes on a loop',
      'Ride to a park you haven’t biked to',
      'Learn to fix a flat tyre at home',
      'Ride somewhere 5 km away',
      'Plan a ride with a stop for food',
    ],
  },
  {
    id: 'skateboard', name: 'Skateboarding', group: 'Moving', icon: 'Activity', match: /skate|longboard/i,
    steps: [
      'Stand on the board on grass and find your comfy stance',
      'Push once and roll, on a flat smooth spot',
      'Push three times and roll to a stop',
      'Turn gently by leaning on your toes and heels',
      'Stop by stepping off safely, ten times',
    ],
    next: [
      'Roll a whole length of a quiet path',
      'Carve slow S-turns',
      'Try a kick turn, back wheels on the ground',
      'Ride a very gentle slope',
      'Visit a skate park at a quiet time',
    ],
  },
  {
    id: 'dance', name: 'Dancing', group: 'Moving', icon: 'Activity', match: /danc|salsa|hip.?hop|ballet/i,
    steps: [
      'Put on one song and just move, no one watching',
      'Step side to side on the beat for a whole song',
      'Add your arms to the step',
      'Learn one basic step of a style you like, from a friend or a class',
      'Do that step through a whole song',
    ],
    next: [
      'Learn a second step',
      'Link the two steps together',
      'Dance a whole song without stopping',
      'Try one beginner class',
      'Dance with someone',
    ],
  },
  {
    id: 'juggling', name: 'Juggling', group: 'Moving', icon: 'Activity', match: /juggl/i,
    steps: [
      'Throw one ball from hand to hand, eye height, twenty times',
      'Two balls: throw, throw, catch, catch',
      'Two balls, ten times in a row',
      'Three balls: throw just two of them and stop',
      'Three balls: try three throws in a row',
    ],
    next: [
      'Three balls: five throws in a row',
      'Three balls: ten throws in a row',
      'Juggle for thirty seconds',
      'Juggle outside in a park',
      'Try one trick: a throw under your leg',
    ],
  },
  {
    id: 'climbing', name: 'Bouldering', group: 'Moving', icon: 'Stairs', match: /climb|boulder/i,
    steps: [
      'Visit an indoor climbing wall and do the short intro',
      'Climb the easiest problem three times',
      'Practice climbing down safely and falling on the mat',
      'Climb using your legs more than your arms',
      'Try the next grade up once',
    ],
    next: [
      'Climb three problems of the next grade',
      'Do a five-minute finger and shoulder warm-up first',
      'Watch someone climb a problem, then try their way',
      'Go with a friend',
      'Finish a problem that stopped you before',
    ],
  },
  {
    id: 'football', name: 'Ball skills', group: 'Moving', icon: 'Activity', match: /football|soccer|keep.?(ie|y).?up|basketball|tennis|volleyball|frisbee/i,
    steps: [
      'Bounce, kick or throw the ball against a wall, twenty times',
      'Do the same with your other side',
      'Keep it going five times in a row',
      'Ten times in a row',
      'Play for ten minutes in the park',
    ],
    next: [
      'Twenty in a row',
      'Try it while walking',
      'Ask someone to play catch or pass with you',
      'Find a pickup game or a court near you',
      'Play one real game',
    ],
  },

  // ---------- Outdoors ----------
  {
    id: 'birds', name: 'Birdwatching', group: 'Outdoors', icon: 'Leaf', match: /bird/i,
    steps: [
      'Sit by a window or in a park for ten minutes and count birds',
      'Learn three birds you see often by sight',
      'Notice one bird’s call and match it to the bird',
      'Walk a park slowly and spot five different kinds',
      'Keep a paper list of every bird you know',
    ],
    next: [
      'Learn three more birds',
      'Go out at sunrise once, when birds are busiest',
      'Visit a lake or river and spot water birds',
      'Sketch one bird',
      'Put out water or seeds and watch who comes',
    ],
  },
  {
    id: 'plants', name: 'Growing plants', group: 'Outdoors', icon: 'Seedling', match: /plant|garden|grow|herb/i,
    steps: [
      'Get one easy plant or a pot of herbs',
      'Find the right window: how much sun it gets',
      'Water it when the top of the soil is dry, not before',
      'Plant a few seeds (cress or basil) in a cup',
      'Move one plant to a bigger pot',
    ],
    next: [
      'Take a cutting and root it in water',
      'Grow something you can eat',
      'Cook with something you grew',
      'Learn the names of three trees on your street',
      'Visit a garden or a plant market',
    ],
  },
  {
    id: 'navigation', name: 'Map and compass', group: 'Outdoors', icon: 'Compass', match: /map|compass|navigat|orienteer|hik/i,
    steps: [
      'Find north from where you live without the phone',
      'Get a paper map of your area and find your street',
      'Walk to a place using only the paper map',
      'Learn what contour lines mean and find a hill on the map',
      'Plan a short walk on the map, then walk it',
    ],
    next: [
      'Take a bearing with a compass to something you can see',
      'Walk a loop of 5 km using the map',
      'Find north from the sun, morning and afternoon',
      'Plan a half-day hike with a stop for food',
      'Go on that hike',
    ],
  },
  {
    id: 'stars', name: 'Stargazing', group: 'Outdoors', icon: 'MoonStars', match: /stargaz\w*|astronom\w*|constellation|\bstars?\b|night sky/i,
    steps: [
      'Go outside on a clear night and let your eyes adjust for ten minutes',
      'Find the brightest thing in the sky',
      'Find one constellation you’ve heard of',
      'Watch the moon on three nights and notice how it changes',
      'Sketch where three bright stars are',
    ],
    next: [
      'Find two more constellations',
      'Spot a planet',
      'Go somewhere darker, away from street lights',
      'Look at the moon through binoculars',
      'Watch for a meteor shower night',
    ],
  },

  // ---------- Mind ----------
  {
    id: 'sign', name: 'Sign language', group: 'Mind', icon: 'Smile', match: /sign language|\bbsl\b|\basl\b|signing/i,
    steps: [
      'Learn to fingerspell your name, from a book or a class',
      'Fingerspell the whole alphabet slowly',
      'Learn hello, thank you, please and sorry',
      'Learn five signs for family',
      'Sign three sentences about yourself to a mirror',
    ],
    next: [
      'Learn numbers one to twenty',
      'Learn ten everyday signs (eat, drink, home, work…)',
      'Practice a short chat with someone',
      'Learn signs for feelings',
      'Look up a local class or meetup',
    ],
  },
  {
    id: 'language', name: 'A new language', group: 'Mind', icon: 'Message',
    match: /spanish|french|german|italian|japanese|portuguese|korean|chinese|mandarin|arabic|dutch|polish|turkish|greek|hindi|language/i,
    steps: [
      'Learn how to say hello, please and thank you, out loud',
      'Count to ten out loud',
      'Learn five words for things in your room and point at them',
      'Say three sentences about yourself',
      'Learn ten food words and use them at your next meal',
      'Write five lines about your day, on paper',
    ],
    next: [
      'Learn the days of the week',
      'Order a coffee in it, out loud, even pretend',
      'Read one short children’s book or text in it',
      'Learn twenty everyday verbs',
      'Have a five-minute chat with someone who speaks it',
      'Write a short postcard in it',
    ],
  },
  {
    id: 'chess', name: 'Chess', group: 'Mind', icon: 'Layout', match: /chess/i,
    steps: [
      'Set up the board from memory',
      'Learn how each piece moves, on a real board',
      'Play one game against someone, win or lose',
      'Learn one opening move and why',
      'Solve three puzzles from a book or paper',
    ],
    next: [
      'Learn how to checkmate with a queen and king',
      'Learn castling and when to do it',
      'Play three games and look back at one mistake each',
      'Learn one more opening',
      'Visit a chess club or a café with boards',
    ],
  },
  {
    id: 'writing', name: 'Writing', group: 'Mind', icon: 'Notes', match: /writ|journal|story|poem|poetry/i,
    steps: [
      'Write for five minutes on paper without stopping',
      'Describe one room using all five senses',
      'Write one page about something that happened today',
      'Write a short scene with two people talking',
      'Read it out loud and change three words',
    ],
    next: [
      'Write a very short story: beginning, middle, end',
      'Write in a café or a library',
      'Write a poem of eight lines',
      'Rewrite your short story a week later',
      'Share one piece with someone you trust',
    ],
  },
  {
    id: 'meditation', name: 'Meditation', group: 'Mind', icon: 'Leaf', match: /meditat|mindful|breath/i,
    steps: [
      'Sit still for two minutes and count ten breaths, then start again',
      'Sit for five minutes, noticing sounds',
      'Do a slow body scan from feet to head',
      'Walk slowly for five minutes, feeling each step',
      'Sit for ten minutes',
    ],
    next: [
      'Sit outside for ten minutes',
      'Notice one feeling without changing it',
      'Sit for fifteen minutes',
      'Do one practice the moment you wake up',
      'Try a group sit or class once',
    ],
  },
  {
    id: 'speaking', name: 'Speaking up', group: 'Mind', icon: 'Message', match: /speak|speech|present|confiden/i,
    steps: [
      'Say one thing you like about today, out loud, in one minute',
      'Tell a short story about your week to a mirror',
      'Record a one-minute talk and listen back, kindly',
      'Ask one question in a shop or class',
      'Tell a friend a story on purpose, start to finish',
    ],
    next: [
      'Give a two-minute talk on something you love, to one person',
      'Practice pausing instead of saying um',
      'Speak up once in a group',
      'Give the talk to three people',
      'Look up an open mic or a speaking club',
    ],
  },
  {
    id: 'cube', name: 'Puzzle cube', group: 'Mind', icon: 'Layout', match: /rubik|cube|puzzle/i,
    steps: [
      'Make a white cross on one side',
      'Finish the whole white side',
      'Finish the first two layers',
      'Make a yellow cross on top',
      'Solve the whole cube, with a paper guide',
    ],
    next: [
      'Solve it twice without the guide',
      'Time one solve with a kitchen timer',
      'Solve it under five minutes',
      'Teach someone the white cross',
      'Solve it under three minutes',
    ],
  },
  {
    id: 'magic', name: 'Magic tricks', group: 'Mind', icon: 'Wand', match: /magic|card trick|sleight/i,
    steps: [
      'Learn one simple card trick from a book or a friend',
      'Do it ten times in front of a mirror',
      'Learn a coin vanish',
      'Practice your patter: what you say while you do it',
      'Show one trick to someone',
    ],
    next: [
      'Learn a second card trick',
      'Do both tricks in a row smoothly',
      'Learn a simple shuffle that keeps one card in place',
      'Show the tricks to a small group',
      'Make up your own small twist on one trick',
    ],
  },

  // ---------- Kitchen ----------
  {
    id: 'bread', name: 'Baking bread', group: 'Kitchen', icon: 'ChefHat', match: /bread|bak|sourdough|pastry/i,
    steps: [
      'Make a simple flatbread in a pan',
      'Make a basic white loaf, following a recipe exactly',
      'Knead by hand for ten minutes, feeling the dough change',
      'Bake rolls instead of a loaf',
      'Make the loaf again without looking at the recipe much',
    ],
    next: [
      'Make a no-knead loaf that rises overnight',
      'Add seeds or herbs to the dough',
      'Bake a simple cake from scratch',
      'Bake something for someone',
      'Start a sourdough starter, if you want a project',
    ],
  },
  {
    id: 'cooking', name: 'Cooking', group: 'Kitchen', icon: 'ChefHat', match: /cook|kitchen|chef|meal/i,
    steps: [
      'Cook perfect scrambled eggs',
      'Chop one onion, slowly and safely',
      'Make a simple tomato sauce',
      'Cook rice or pasta without a timer app, just by tasting',
      'Cook one full meal you have never made',
      'Cook that meal again without the recipe',
    ],
    next: [
      'Make a soup from what’s in the fridge',
      'Roast vegetables until they’re golden',
      'Cook a dish from another country',
      'Make a sauce from scratch: white sauce or a dressing',
      'Cook dinner for someone',
      'Cook three meals for the week in one go',
    ],
  },

  // ---------- Everyday ----------
  {
    id: 'firstaid', name: 'First aid', group: 'Everyday', icon: 'Heart', match: /first.?aid|cpr/i,
    steps: [
      'Find your local emergency number and learn it by heart',
      'Put together a small first-aid kit',
      'Learn the recovery position from a guide, then practice on a pillow',
      'Learn how to clean and cover a small cut',
      'Look up a real first-aid course near you and book it',
    ],
    next: [
      'Go to the course',
      'Learn what to do for a burn',
      'Learn the signs of a stroke',
      'Show someone at home where the kit is',
      'Refresh what you learned after three months',
    ],
  },
  {
    id: 'bikefix', name: 'Fixing your bike', group: 'Everyday', icon: 'Bike', match: /bike repair|fix(ing)? (a |my |the )?bike|bike maint\w*|bicycle repair/i,
    steps: [
      'Clean the chain with a rag',
      'Oil the chain, one drop per link, then wipe',
      'Take a wheel off and put it back',
      'Find and patch a hole in an old inner tube',
      'Adjust the brakes so they bite firmly',
    ],
    next: [
      'Fix a real flat tyre on the bike',
      'Adjust the seat to the right height',
      'Learn how the gears move, and tune one click',
      'Help a friend with their bike',
      'Visit a community bike workshop',
    ],
  },
];

export const pathById = (id: string | undefined) => (id ? SKILL_PATHS.find((p) => p.id === id) : undefined);

/**
 * The path for a typed name, if one fits. When several fit, the longest match
 * wins, so "bike repair" gets bike fixing, not cycling.
 */
export function pathFor(name: string): SkillPath | undefined {
  if (!name.trim()) return undefined;
  let best: SkillPath | undefined; let len = 0;
  for (const p of SKILL_PATHS) {
    const m = name.match(p.match);
    if (m && m[0].length > len) { best = p; len = m[0].length; }
  }
  return best;
}

export const pathsIn = (group: PathGroup) => SKILL_PATHS.filter((p) => p.group === group);
