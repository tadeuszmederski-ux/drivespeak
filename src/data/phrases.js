// Practical spoken English curriculum tailored for hands-free car training
// Built-in Pack 1 (96 foundation sentences) + Progressive Packs 2 & 3 (180 expansion sentences = 276 total!)

import { EXPANSION_PHRASES } from './phrases_packs.js';

export const MAX_PACK_STAGE = 3;

export const CATEGORIES = [
  { id: 'travel', name: 'Podróż i droga', icon: '🚗', desc: 'Samochód, lotnisko, hotel, nawigacja' },
  { id: 'everyday', name: 'Codzienne rozmowy', icon: '💬', desc: 'Naturalne zwroty na co dzień' },
  { id: 'business', name: 'Praca i spotkania', icon: '💼', desc: 'Ustalenia, telefony, terminy, maile' },
  { id: 'audits', name: 'Audyty i wizyty w zakładzie', icon: '🏭', desc: 'Dokumentacja, produkcja, ISO, energia i środowisko' },
  { id: 'fluency', name: 'Idiomy i Phrasal Verbs', icon: '🔥', desc: 'Płynny, naturalny angielski w zdaniach' },
  { id: 'custom', name: 'Własne zwroty', icon: '⭐', desc: 'Dodane przez Ciebie zdania i słówka' }
];

const PACK1_PHRASES = [
  // ======================== 🚗 TRAVEL & DRIVING ========================
  {
    id: 'tr-01', cat: 'travel', level: 'A2',
    pl: 'Utknąłem w korku, będę za dwadzieścia minut.',
    en: "I'm stuck in traffic, I'll be there in twenty minutes.",
    accepted: ["I am stuck in a traffic jam I will be there in twenty minutes", "I'm stuck in traffic and I'll arrive in twenty minutes"]
  },
  {
    id: 'tr-02', cat: 'travel', level: 'A2',
    pl: 'Gdzie jest najbliższa stacja ładowania lub stacja paliw?',
    en: 'Where is the nearest charging station or gas station?',
    accepted: ['Where is the closest petrol station', 'Where is the nearest gas station', 'Where is the closest charging station']
  },
  {
    id: 'tr-03', cat: 'travel', level: 'B1',
    pl: 'Nawigacja pokazuje wypadek przed nami, zjedźmy kolejnym zjazdem.',
    en: "The navigation shows an accident ahead, let's take the next exit.",
    accepted: ["GPS shows an accident ahead let's take the next exit", "The satnav shows a crash ahead let's take the next exit"]
  },
  {
    id: 'tr-04', cat: 'travel', level: 'A2',
    pl: 'Mam rezerwację na moje nazwisko na dwie noce.',
    en: 'I have a reservation under my name for two nights.',
    accepted: ['I have a booking under my name for two nights', 'I made a reservation in my name for two nights']
  },
  {
    id: 'tr-05', cat: 'travel', level: 'B1',
    pl: 'Czy parking jest wliczony w cenę pokoju?',
    en: 'Is parking included in the room rate?',
    accepted: ['Is parking included in the price of the room', 'Is the parking included in the price']
  },
  {
    id: 'tr-06', cat: 'travel', level: 'B1',
    pl: 'Czy możliwe jest późniejsze wymeldowanie jutro?',
    en: 'Would a late checkout be possible tomorrow?',
    accepted: ['Is a late check out possible tomorrow', 'Can I get a late checkout tomorrow']
  },
  {
    id: 'tr-07', cat: 'travel', level: 'A2',
    pl: 'Ile czasu zajmuje dojazd stąd na lotnisko?',
    en: 'How long does it take to get to the airport from here?',
    accepted: ['How long does it take to drive to the airport from here']
  },
  {
    id: 'tr-08', cat: 'travel', level: 'B1',
    pl: 'Mój lot został opóźniony o prawie dwie godziny.',
    en: 'My flight has been delayed by almost two hours.',
    accepted: ['My flight was delayed by nearly two hours', 'My flight is delayed by almost two hours']
  },
  {
    id: 'tr-09', cat: 'travel', level: 'B1',
    pl: 'Wolałbym miejsce przy oknie, jeśli jakieś jest wolne.',
    en: "I'd prefer a window seat if there is one available.",
    accepted: ['I would like a window seat if one is available', 'I prefer a window seat if available']
  },
  {
    id: 'tr-10', cat: 'travel', level: 'B1',
    pl: 'Czy mogę zapłacić kartą, czy przyjmujecie tylko gotówkę?',
    en: 'Can I pay by card, or do you only take cash?',
    accepted: ['Can I pay with a card or do you only accept cash']
  },
  {
    id: 'tr-11', cat: 'travel', level: 'B2',
    pl: 'Wygląda na to, że skręciliśmy w złą drogę kilka kilometrów temu.',
    en: 'It looks like we took a wrong turn a few kilometers back.',
    accepted: ['Looks like we made a wrong turn a few kilometers ago']
  },
  {
    id: 'tr-12', cat: 'travel', level: 'B1',
    pl: 'Zatrzymajmy się na szybką kawę na następnym MOP-ie.',
    en: "Let's pull over for a quick coffee at the next rest area.",
    accepted: ["Let's stop for a quick coffee at the next service station", "Let's stop for coffee at the next rest stop"]
  },
  {
    id: 'tr-13', cat: 'travel', level: 'A2',
    pl: 'Czy może mi Pan wysłać dokładną pinezkę z lokalizacją?',
    en: 'Could you send me the exact location pin?',
    accepted: ['Can you send me the exact location on the map', 'Could you share the exact location pin with me']
  },
  {
    id: 'tr-14', cat: 'travel', level: 'B2',
    pl: 'Droga jest śliska przez marznący deszcz, więc jadę ostrożnie.',
    en: "The road is slippery due to freezing rain, so I'm driving carefully.",
    accepted: ['The road is slippery because of freezing rain so I am driving carefully']
  },
  {
    id: 'tr-15', cat: 'travel', level: 'B1',
    pl: 'Gdzie powinienem zaparkować jako gość odwiedzający firmę?',
    en: 'Where should I park as a visitor to the company?',
    accepted: ['Where can I park as a visitor', 'Where is the visitor parking']
  },
  {
    id: 'tr-16', cat: 'travel', level: 'A2',
    pl: 'Poproszę rachunek z numerem NIP mojej firmy.',
    en: "Could I get an invoice with my company's VAT number?",
    accepted: ['Can I have an invoice with my company tax number', 'Please issue an invoice with my VAT number']
  },
  {
    id: 'tr-17', cat: 'travel', level: 'C1',
    pl: 'Gdyby nie objazd na autostradzie, dotarlibyśmy na miejsce z dużym zapasem czasu.',
    en: 'Had it not been for the highway detour, we would have arrived with plenty of time to spare.',
    accepted: ['If it had not been for the motorway detour we would have arrived with plenty of time to spare']
  },
  {
    id: 'tr-18', cat: 'travel', level: 'C1',
    pl: 'Biorąc pod uwagę warunki drogowe, bezpieczniej będzie przełożyć wyjazd na jutro świcie.',
    en: 'Given the road conditions, it would be safer to postpone the departure until dawn tomorrow.',
    accepted: ['Considering the road conditions it will be safer to delay our trip until early tomorrow morning']
  },

  // ======================== 💬 EVERYDAY CONVERSATIONS ========================
  {
    id: 'ev-01', cat: 'everyday', level: 'A2',
    pl: 'Nie ma pośpiechu, daj mi znać, kiedy będziesz wolny.',
    en: "There's no rush, just let me know when you're free.",
    accepted: ['No rush let me know when you are available', 'Take your time let me know when you are free']
  },
  {
    id: 'ev-02', cat: 'everyday', level: 'B1',
    pl: 'To brzmi jak świetny plan, wchodzę w to.',
    en: "That sounds like a great plan, count me in.",
    accepted: ["Sounds like a great plan I'm in", "That sounds great count me in"]
  },
  {
    id: 'ev-03', cat: 'everyday', level: 'B1',
    pl: 'Szczerze mówiąc, nie spodziewałem się, że to pójdzie tak gładko.',
    en: "To be honest, I didn't expect it to go so smoothly.",
    accepted: ['Honestly I did not expect this to go that smoothly']
  },
  {
    id: 'ev-04', cat: 'everyday', level: 'A2',
    pl: 'Przepraszam, nie dosłyszałem ostatniego zdania.',
    en: "Sorry, I didn't quite catch the last sentence.",
    accepted: ['I am sorry I missed the last sentence', 'Sorry I did not hear the last sentence']
  },
  {
    id: 'ev-05', cat: 'everyday', level: 'B1',
    pl: 'Czy mógłbyś mówić odrobinę wolniej?',
    en: 'Could you speak a little bit slower, please?',
    accepted: ['Can you speak a little more slowly please', 'Could you speak a bit slower']
  },
  {
    id: 'ev-06', cat: 'everyday', level: 'B1',
    pl: 'Zastanawiam się, czy uda nam się to skończyć przed weekendem.',
    en: 'I wonder if we can get this done before the weekend.',
    accepted: ['I am wondering if we can finish this before the weekend']
  },
  {
    id: 'ev-07', cat: 'everyday', level: 'B1',
    pl: 'To zależy od tego, o której godzinie wrócę do domu.',
    en: 'It depends on what time I get back home.',
    accepted: ['That depends on when I come back home', 'It depends what time I arrive home']
  },
  {
    id: 'ev-08', cat: 'everyday', level: 'B2',
    pl: 'Im szybciej zaczniemy, tym szybciej będziemy mieli to z głowy.',
    en: 'The sooner we start, the sooner we get it out of the way.',
    accepted: ['The sooner we start the sooner we will finish it']
  },
  {
    id: 'ev-09', cat: 'everyday', level: 'A2',
    pl: 'Oddzwonię do Ciebie, jak tylko dojadę na miejsce.',
    en: "I'll call you back as soon as I arrive.",
    accepted: ['I will call you back once I get there', "I'll ring you back as soon as I get there"]
  },
  {
    id: 'ev-10', cat: 'everyday', level: 'B1',
    pl: 'Nie jestem pewien, czy dobrze zrozumiałem, o co Ci chodzi.',
    en: "I'm not sure I fully understood what you mean.",
    accepted: ['I am not sure if I understood your point correctly']
  },
  {
    id: 'ev-11', cat: 'everyday', level: 'B1',
    pl: 'Miałem dziś naprawdę intensywny dzień od samego rana.',
    en: "I've had a really hectic day since early morning.",
    accepted: ['I had a really busy day from the very morning', "I've had a very busy day today"]
  },
  {
    id: 'ev-12', cat: 'everyday', level: 'B2',
    pl: 'Gdybym wiedział o tym wcześniej, zorganizowałbym to inaczej.',
    en: 'If I had known about it earlier, I would have arranged it differently.',
    accepted: ['Had I known earlier I would have organized it differently']
  },
  {
    id: 'ev-13', cat: 'everyday', level: 'B1',
    pl: 'Nie przejmuj się tym, każdemu może się zdarzyć.',
    en: "Don't worry about it, it can happen to anyone.",
    accepted: ['Do not worry about that it happens to everyone']
  },
  {
    id: 'ev-14', cat: 'everyday', level: 'B1',
    pl: 'Przypomnij mi proszę jutro rano, żebym tego nie przeoczył.',
    en: "Please remind me tomorrow morning so I don't miss it.",
    accepted: ["Remind me tomorrow morning please so I don't overlook it"]
  },
  {
    id: 'ev-15', cat: 'everyday', level: 'B2',
    pl: 'Nie ma sensu tracić czasu na rzeczy, na które nie mamy wpływu.',
    en: "There's no point wasting time on things beyond our control.",
    accepted: ['There is no point in wasting time on things we cannot control']
  },
  {
    id: 'ev-16', cat: 'everyday', level: 'A2',
    pl: 'Co proponujesz zrobić w takiej sytuacji?',
    en: 'What do you suggest doing in this situation?',
    accepted: ['What do you recommend we do in this situation', 'What would you suggest in this case']
  },
  {
    id: 'ev-17', cat: 'everyday', level: 'B1',
    pl: 'Dziękuję za cierpliwość, już prawie skończyłem.',
    en: "Thanks for your patience, I'm almost done.",
    accepted: ['Thank you for your patience I have almost finished']
  },
  {
    id: 'ev-18', cat: 'everyday', level: 'B2',
    pl: 'Weźmy to pod uwagę przy podejmowaniu ostatecznej decyzji.',
    en: "Let's take that into account when making the final decision.",
    accepted: ["Let's keep that in mind when we make the final decision"]
  },
  {
    id: 'ev-19', cat: 'everyday', level: 'C1',
    pl: 'Z perspektywy czasu widzę, że niepotrzebnie martwiliśmy się na zapas.',
    en: 'In hindsight, I can see we were worrying unnecessarily ahead of time.',
    accepted: ['Looking back I see that we worried needlessly in advance']
  },
  {
    id: 'ev-20', cat: 'everyday', level: 'C1',
    pl: 'Mało prawdopodobne, żeby zmienili zdanie na tak późnym etapie.',
    en: 'They are unlikely to have a change of heart at such a late stage.',
    accepted: ['It is unlikely that they will change their minds this late in the game']
  },

  // ======================== 💼 BUSINESS & MEETINGS ========================
  {
    id: 'bz-01', cat: 'business', level: 'B1',
    pl: 'Czy możemy przełożyć nasze spotkanie na jutro rano?',
    en: 'Could we reschedule our meeting to tomorrow morning?',
    accepted: ['Can we move our meeting to tomorrow morning', 'Could we postpone our meeting until tomorrow morning']
  },
  {
    id: 'bz-02', cat: 'business', level: 'B1',
    pl: 'Przejdźmy od razu do najważniejszego punktu agendy.',
    en: "Let's get straight to the main item on the agenda.",
    accepted: ["Let's jump straight to the most important point on the agenda"]
  },
  {
    id: 'bz-03', cat: 'business', level: 'B1',
    pl: 'Wyślę krótkie podsumowanie mailowe zaraz po naszej rozmowie.',
    en: "I'll send a brief email summary right after our call.",
    accepted: ['I will send a short summary by email right after our conversation']
  },
  {
    id: 'bz-04', cat: 'business', level: 'B2',
    pl: 'Musimy doprecyzować zakres projektu, zanim podamy wycenę.',
    en: 'We need to clarify the project scope before giving a quote.',
    accepted: ['We have to define the scope of the project before providing an estimate']
  },
  {
    id: 'bz-05', cat: 'business', level: 'B1',
    pl: 'Jaki jest ostateczny termin przesłania wszystkich dokumentów?',
    en: 'What is the final deadline for submitting all the documents?',
    accepted: ['When is the deadline to send all the documents']
  },
  {
    id: 'bz-06', cat: 'business', level: 'B2',
    pl: 'Obawiam się, że ten harmonogram jest zbyt optymistyczny.',
    en: "I'm afraid this timeline is a bit too optimistic.",
    accepted: ['I am afraid that this schedule is too optimistic']
  },
  {
    id: 'bz-07', cat: 'business', level: 'B1',
    pl: 'Czy wszyscy dobrze mnie słyszą i widzą udostępniony ekran?',
    en: 'Can everyone hear me clearly and see my shared screen?',
    accepted: ['Can everybody hear me well and see my screen']
  },
  {
    id: 'bz-08', cat: 'business', level: 'B2',
    pl: 'Upewnijmy się, że oboje rozumiemy te ustalenia w ten sam sposób.',
    en: "Let's make sure we're both on the same page.",
    accepted: ["Let's make sure we understand these arrangements the same way"]
  },
  {
    id: 'bz-09', cat: 'business', level: 'B1',
    pl: 'Kto jest odpowiedzialny za zatwierdzenie końcowego raportu?',
    en: 'Who is responsible for approving the final report?',
    accepted: ['Who is in charge of signing off on the final report']
  },
  {
    id: 'bz-10', cat: 'business', level: 'B2',
    pl: 'Potrzebuję jeszcze jednego dnia na dokładne sprawdzenie obliczeń.',
    en: 'I need one more day to double-check the calculations.',
    accepted: ['I need another day to verify the calculations thoroughly']
  },
  {
    id: 'bz-11', cat: 'business', level: 'B1',
    pl: 'Zgadzam się z Tobą co do zasady, ale diabeł tkwi w szczegółach.',
    en: 'I agree with you in principle, but the devil is in the details.',
    accepted: ['In principle I agree with you but the devil is in the details']
  },
  {
    id: 'bz-12', cat: 'business', level: 'B2',
    pl: 'Wróćmy do tego tematu na początku przyszłego tygodnia.',
    en: "Let's circle back to this topic early next week.",
    accepted: ["Let's revisit this topic at the beginning of next week"]
  },
  {
    id: 'bz-13', cat: 'business', level: 'B1',
    pl: 'Czy możesz załączyć najnowszą wersję arkusza kalkulacyjnego?',
    en: 'Could you attach the latest version of the spreadsheet?',
    accepted: ['Can you attach the newest version of the Excel file']
  },
  {
    id: 'bz-14', cat: 'business', level: 'B2',
    pl: 'Z mojego doświadczenia wynika, że to rozwiązanie oszczędza mnóstwo czasu.',
    en: 'In my experience, this solution saves a lot of time.',
    accepted: ['From my experience this approach saves plenty of time']
  },
  {
    id: 'bz-15', cat: 'business', level: 'B2',
    pl: 'Czy są jeszcze jakieś otwarte kwestie, które powinniśmy dziś omówić?',
    en: 'Are there any other open issues we should cover today?',
    accepted: ['Are there any remaining questions we need to discuss today']
  },
  {
    id: 'bz-16', cat: 'business', level: 'B1',
    pl: 'Jadę teraz samochodem, więc mogę rozmawiać, ale nie mam przed sobą komputera.',
    en: "I'm driving right now, so I can talk, but I'm not in front of my computer.",
    accepted: ['I am in the car right now so I can speak but I do not have my laptop open']
  },
  {
    id: 'bz-17', cat: 'business', level: 'B2',
    pl: 'Proszę dać mi znać, jeśli pojawią się jakiekolwiek nieprzewidziane opóźnienia.',
    en: 'Please keep me posted if any unexpected delays come up.',
    accepted: ['Please let me know if there are any unforeseen delays']
  },
  {
    id: 'bz-18', cat: 'business', level: 'C1',
    pl: 'To kompromis, który powinien być do przyjęcia dla obu stron.',
    en: 'That is a compromise that should be acceptable to both sides.',
    accepted: ['This is a middle ground acceptable to both parties']
  },
  {
    id: 'bz-19', cat: 'business', level: 'A2',
    pl: 'Mam dziś dwa spotkania online po południu.',
    en: 'I have two online meetings this afternoon.',
    accepted: ['I have got two online calls this afternoon']
  },
  {
    id: 'bz-20', cat: 'business', level: 'A2',
    pl: 'Proszę o potwierdzenie otrzymania mojego maila.',
    en: 'Please confirm that you received my email.',
    accepted: ['Could you confirm receipt of my email', 'Please let me know you got my email']
  },
  {
    id: 'bz-21', cat: 'business', level: 'C1',
    pl: 'Zanim podejmiemy wiążące zobowiązania, musimy ocenić ryzyko finansowe.',
    en: 'Before making any binding commitments, we need to assess the financial exposure.',
    accepted: ['Prior to making binding commitments we must evaluate the financial risk']
  },

  // ======================== 🏭 AUDITS, SITE VISITS & ENGINEERING ========================
  {
    id: 'au-01', cat: 'audits', level: 'B1',
    pl: 'Zacznijmy od krótkiego spotkania otwierającego z kierownictwem zakładu.',
    en: "Let's start with a brief opening meeting with the plant management.",
    accepted: ["Let's begin with a short opening meeting with site management"]
  },
  {
    id: 'au-02', cat: 'audits', level: 'B2',
    pl: 'Celem audytu jest potwierdzenie zgodności z wymaganiami normy.',
    en: 'The purpose of the audit is to confirm compliance with the standard.',
    accepted: ['The objective of the audit is to verify conformity with the standard requirements']
  },
  {
    id: 'au-03', cat: 'audits', level: 'B1',
    pl: 'Czy mogę zobaczyć zapisy z ostatniego przeglądu zarządzania?',
    en: 'Could I see the records from the latest management review?',
    accepted: ['Can you show me the minutes from the last management review']
  },
  {
    id: 'au-04', cat: 'audits', level: 'B2',
    pl: 'Przejdźmy teraz na halę produkcyjną, żeby zobaczyć proces w praktyce.',
    en: "Let's walk through the production floor to see the process in action.",
    accepted: ["Let's go to the shop floor now to observe the process in practice"]
  },
  {
    id: 'au-05', cat: 'audits', level: 'B1',
    pl: 'Jakie środki ochrony indywidualnej są wymagane w tej strefie?',
    en: 'What personal protective equipment is required in this area?',
    accepted: ['What PPE is required in this zone']
  },
  {
    id: 'au-06', cat: 'audits', level: 'B2',
    pl: 'Jak monitorujecie zużycie energii elektrycznej i gazu na tej linii?',
    en: 'How do you monitor electricity and gas consumption on this line?',
    accepted: ['How is power and gas usage monitored on this production line']
  },
  {
    id: 'au-07', cat: 'audits', level: 'B2',
    pl: 'Czy karty charakterystyki substancji chemicznych są aktualne i dostępne dla operatorów?',
    en: 'Are the safety data sheets up to date and accessible to operators?',
    accepted: ['Are the MSDS sheets current and available at the workstation']
  },
  {
    id: 'au-08', cat: 'audits', level: 'B2',
    pl: 'Zidentyfikowaliśmy jedną drobną niezgodność oraz dwa potencjały do doskonalenia.',
    en: 'We identified one minor nonconformity and two opportunities for improvement.',
    accepted: ['We found one minor non-conformity and two observations for improvement']
  },
  {
    id: 'au-09', cat: 'audits', level: 'B2',
    pl: 'Proszę przedstawić analizę przyczyn źródłowych oraz plan działań korygujących.',
    en: 'Please provide a root cause analysis and a corrective action plan.',
    accepted: ['Could you submit the root cause analysis and corrective actions']
  },
  {
    id: 'au-10', cat: 'audits', level: 'B1',
    pl: 'Kiedy było ostatnie wzorcowanie tego przyrządu pomiarowego?',
    en: 'When was the last calibration of this measuring instrument?',
    accepted: ['When was this measuring device last calibrated']
  },
  {
    id: 'au-11', cat: 'audits', level: 'B2',
    pl: 'W jaki sposób zapewniacie identyfikowalność surowców z recyklingu?',
    en: 'How do you ensure traceability of recycled raw materials?',
    accepted: ['How do you maintain full traceability for recycled materials']
  },
  {
    id: 'au-12', cat: 'audits', level: 'C1',
    pl: 'Dowody obiektywne potwierdzają, że procedura jest skutecznie wdrożona.',
    en: 'Objective evidence confirms that the procedure is effectively implemented.',
    accepted: ['The objective evidence shows the procedure works effectively in practice']
  },
  {
    id: 'au-13', cat: 'audits', level: 'B2',
    pl: 'Czy posiadacie aktualne pozwolenie na emisję gazów lub pyłów do powietrza?',
    en: 'Do you hold a valid permit for air emissions?',
    accepted: ['Do you have a current environmental permit for emissions to air']
  },
  {
    id: 'au-14', cat: 'audits', level: 'B2',
    pl: 'Modernizacja oświetlenia i odzysk ciepła znacząco obniżą ślad węglowy.',
    en: 'Upgrading lighting and heat recovery will significantly reduce the carbon footprint.',
    accepted: ['LED lighting retrofit and heat recovery will substantially cut energy consumption']
  },
  {
    id: 'au-15', cat: 'audits', level: 'B1',
    pl: 'Dziękuję całemu zespołowi za otwartość i świetne przygotowanie do audytu.',
    en: 'Thank you to the entire team for your openness and great preparation for the audit.',
    accepted: ['Thanks to the whole team for being transparent and well prepared']
  },
  {
    id: 'au-16', cat: 'audits', level: 'B2',
    pl: 'Projekt raportu prześlę do akceptacji do końca bieżącego tygodnia.',
    en: "I'll send the draft report for review by the end of this week.",
    accepted: ['I will share the draft audit report by Friday']
  },
  {
    id: 'au-17', cat: 'audits', level: 'A2',
    pl: 'Proszę założyć kask ochronny i kamizelkę odblaskową.',
    en: 'Please put on a safety helmet and a high-visibility vest.',
    accepted: ['Please wear a hard hat and a reflective vest']
  },
  {
    id: 'au-18', cat: 'audits', level: 'A2',
    pl: 'Gdzie znajduje się główne wyjście ewakuacyjne z tej hali?',
    en: 'Where is the main emergency exit from this hall?',
    accepted: ['Where is the nearest fire exit in this building']
  },
  {
    id: 'au-19', cat: 'audits', level: 'C1',
    pl: 'Brak systematycznego nadzoru nad podwykonawcami może skutkować poważną niezgodnością.',
    en: 'A lack of systematic oversight of subcontractors could result in a major nonconformity.',
    accepted: ['Insufficient supervision of contractors may lead to a major non-conformity']
  },

  // ======================== 🔥 PHRASAL VERBS & NATURAL FLUENCY ========================
  {
    id: 'fl-01', cat: 'fluency', level: 'B2',
    pl: 'Musiałem odwołać wyjazd w ostatniej chwili z powodu pilnego zlecenia.',
    en: 'I had to call off the trip at the last minute due to an urgent assignment.',
    accepted: ['I had to cancel the trip last minute because of an urgent job']
  },
  {
    id: 'fl-02', cat: 'fluency', level: 'B2',
    pl: 'Okazało się, że problem był znacznie prostszy, niż myśleliśmy.',
    en: 'It turned out that the problem was much simpler than we thought.',
    accepted: ['The issue turned out to be way easier than we expected']
  },
  {
    id: 'fl-03', cat: 'fluency', level: 'B1',
    pl: 'Zajmę się tym tematem od razu po powrocie do biura.',
    en: "I'll look into it right after I get back to the office.",
    accepted: ['I will take care of it as soon as I return to the office']
  },
  {
    id: 'fl-04', cat: 'fluency', level: 'B2',
    pl: 'Kończy nam się czas, więc podsumujmy najważniejsze wnioski.',
    en: "We're running out of time, so let's wrap up the key takeaways.",
    accepted: ["We are running out of time so let's summarize the main conclusions"]
  },
  {
    id: 'fl-05', cat: 'fluency', level: 'B2',
    pl: 'Nie odkładajmy tej decyzji na później, załatwmy to dzisiaj.',
    en: "Let's not put off this decision, let's sort it out today.",
    accepted: ["Don't put this decision off let's get it sorted today"]
  },
  {
    id: 'fl-06', cat: 'fluency', level: 'B2',
    pl: 'Udało nam się wymyślić praktyczne obejście tego błędu.',
    en: 'We managed to come up with a practical workaround for this bug.',
    accepted: ['We came up with a smart workaround for that issue']
  },
  {
    id: 'fl-07', cat: 'fluency', level: 'B2',
    pl: 'Szczerze mówiąc, ta oferta nie spełniła naszych oczekiwań.',
    en: 'Frankly speaking, the offer did not live up to our expectations.',
    accepted: ['To be honest that offer fell short of our expectations']
  },
  {
    id: 'fl-08', cat: 'fluency', level: 'B1',
    pl: 'Czy możesz przejrzeć tę umowę, zanim ją podpiszemy?',
    en: 'Could you go over this contract before we sign it?',
    accepted: ['Can you look through this agreement before we sign it']
  },
  {
    id: 'fl-09', cat: 'fluency', level: 'C1',
    pl: 'W dłuższej perspektywie ta inwestycja zwróci się z nawiązką.',
    en: 'In the long run, this investment will more than pay off.',
    accepted: ['Long term this investment is going to pay for itself many times over']
  },
  {
    id: 'fl-10', cat: 'fluency', level: 'B2',
    pl: 'Trudno nadążyć za ciągłymi zmianami w przepisach.',
    en: "It's hard to keep up with the constant changes in regulations.",
    accepted: ['It is difficult to keep up with constantly changing regulations']
  },
  {
    id: 'fl-11', cat: 'fluency', level: 'B2',
    pl: 'Daj mi chwilę, żebym mógł to dokładnie przemyśleć.',
    en: 'Give me a moment so I can think it through properly.',
    accepted: ['Let me take a moment to think this over carefully']
  },
  {
    id: 'fl-12', cat: 'fluency', level: 'B1',
    pl: 'Na szczęście wszystko ułożyło się po naszej myśli.',
    en: 'Fortunately, everything worked out the way we hoped.',
    accepted: ['Luckily everything worked out in our favor']
  },
  {
    id: 'fl-13', cat: 'fluency', level: 'C1',
    pl: 'Nie owijajmy w bawełnę — musimy obniżyć koszty operacyjne.',
    en: "Let's not beat around the bush, we need to cut operating costs.",
    accepted: ["Let's get straight to the point we have to reduce operational costs"]
  },
  {
    id: 'fl-14', cat: 'fluency', level: 'B2',
    pl: 'Wspomniał o ciekawym szczególe podczas wczorajszej rozmowy.',
    en: 'He brought up an interesting detail during yesterday’s call.',
    accepted: ['He mentioned an interesting point during our call yesterday']
  },
  {
    id: 'fl-15', cat: 'fluency', level: 'B2',
    pl: 'Możesz na mnie liczyć, dopilnuję tego osobiście.',
    en: "You can count on me, I'll see to it personally.",
    accepted: ['You can rely on me I will make sure it gets done personally']
  },
  {
    id: 'fl-16', cat: 'fluency', level: 'C1',
    pl: 'Na razie zostawmy to tak, jak jest, i zobaczymy, jak zadziała.',
    en: "For the time being, let's leave it as it is and see how it plays out.",
    accepted: ["For now let's keep it as is and see how it works"]
  },
  {
    id: 'fl-17', cat: 'fluency', level: 'A2',
    pl: 'Poczekaj chwilę, zaraz sprawdzę to w kalendarzu.',
    en: 'Hold on a second, I will check my calendar right now.',
    accepted: ["Hang on a minute I'll check it in my calendar"]
  },
  {
    id: 'fl-18', cat: 'fluency', level: 'A2',
    pl: 'O której godzinie zwykle zaczynasz i kończysz pracę?',
    en: 'What time do you usually start and finish work?',
    accepted: ['When do you normally start and get off work']
  }
];

export const BUILTIN_PHRASES = [
  ...PACK1_PHRASES.map((p) => ({ ...p, pack: 1 })),
  ...EXPANSION_PHRASES
];
