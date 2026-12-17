import type { Difficulty } from '../contract';

export interface MockQ {
  topic: string;
  difficulty: Difficulty;
  prompt: string;
  options: string[];
  answer: number;
}

/** A small sample set so the UI can be exercised; the real bank lives in src/data. */
export const MOCK_QUESTIONS: MockQ[] = [
  { topic: 'Indian Mythology', difficulty: 'easy', prompt: 'Which bird is the vahana (mount) of Lord Vishnu?', options: ['Garuda', 'Peacock', 'Swan', 'Owl'], answer: 0 },
  { topic: 'Indian Mythology', difficulty: 'medium', prompt: 'Who narrated the Bhagavad Gita to Dhritarashtra as it happened on the battlefield?', options: ['Vidura', 'Sanjaya', 'Vyasa', 'Bhishma'], answer: 1 },
  { topic: 'Greek Mythology', difficulty: 'easy', prompt: 'Who is the Greek king of the gods?', options: ['Apollo', 'Hades', 'Zeus', 'Ares'], answer: 2 },
  { topic: 'Greek Mythology', difficulty: 'hard', prompt: 'Which Titan was punished by having an eagle eat his liver every day?', options: ['Atlas', 'Cronus', 'Hyperion', 'Prometheus'], answer: 3 },
  { topic: 'Norse Mythology', difficulty: 'medium', prompt: 'What is the name of the world tree in Norse mythology?', options: ['Yggdrasil', 'Bifrost', 'Mjolnir', 'Asgard'], answer: 0 },
  { topic: 'Cricket', difficulty: 'easy', prompt: 'Who captained India to the 2011 Cricket World Cup title?', options: ['Sourav Ganguly', 'MS Dhoni', 'Virat Kohli', 'Rahul Dravid'], answer: 1 },
  { topic: 'Cricket', difficulty: 'hard', prompt: 'Who was the first Indian bowler to take a Test hat-trick?', options: ['Kapil Dev', 'Anil Kumble', 'Harbhajan Singh', 'Irfan Pathan'], answer: 2 },
  { topic: 'Olympics', difficulty: 'medium', prompt: 'In which event did Neeraj Chopra win gold at the Tokyo Olympics?', options: ['Shot put', 'Discus', 'Javelin', 'Hammer throw'], answer: 2 },
  { topic: 'Football', difficulty: 'medium', prompt: 'Sunil Chhetri played most of his club career for which ISL side?', options: ['Bengaluru FC', 'Mohun Bagan', 'Kerala Blasters', 'FC Goa'], answer: 0 },
  { topic: 'Bollywood', difficulty: 'easy', prompt: 'Which 1975 film features the characters Jai, Veeru and Gabbar Singh?', options: ['Deewaar', 'Sholay', 'Zanjeer', 'Don'], answer: 1 },
  { topic: 'Bollywood', difficulty: 'medium', prompt: 'Which film won India an Oscar nomination for Best Foreign Language Film in 2002?', options: ['Devdas', 'Swades', 'Lagaan', 'Dil Chahta Hai'], answer: 2 },
  { topic: 'South Cinema', difficulty: 'easy', prompt: 'Naatu Naatu, the Oscar-winning song, is from which film?', options: ['Baahubali 2', 'Pushpa', 'KGF 2', 'RRR'], answer: 3 },
  { topic: 'South Cinema', difficulty: 'hard', prompt: 'Which director made the Malayalam thriller Drishyam (2013)?', options: ['Jeethu Joseph', 'Priyadarshan', 'Lijo Jose Pellissery', 'Aashiq Abu'], answer: 0 },
  { topic: 'Hollywood', difficulty: 'medium', prompt: 'Who directed Inception and Oppenheimer?', options: ['Denis Villeneuve', 'Christopher Nolan', 'Ridley Scott', 'David Fincher'], answer: 1 },
  { topic: 'ISRO & Space', difficulty: 'easy', prompt: 'Which Chandrayaan mission made India the first to land near the Moon\'s south pole?', options: ['Chandrayaan-1', 'Chandrayaan-2', 'Chandrayaan-3', 'Mangalyaan'], answer: 2 },
  { topic: 'ISRO & Space', difficulty: 'hard', prompt: 'What was the name of India\'s first satellite, launched in 1975?', options: ['Bhaskara', 'Aryabhata', 'Rohini', 'INSAT-1A'], answer: 1 },
  { topic: 'Inventions', difficulty: 'medium', prompt: 'Which Indian scientist\'s discovery of light scattering won the 1930 Nobel Prize in Physics?', options: ['C. V. Raman', 'J. C. Bose', 'S. N. Bose', 'Homi Bhabha'], answer: 0 },
  { topic: 'Human Body', difficulty: 'easy', prompt: 'Which is the largest organ of the human body?', options: ['Liver', 'Brain', 'Lungs', 'Skin'], answer: 3 },
  { topic: 'Ancient India', difficulty: 'medium', prompt: 'Which Mauryan emperor embraced Buddhism after the Kalinga war?', options: ['Chandragupta', 'Bindusara', 'Ashoka', 'Samudragupta'], answer: 2 },
  { topic: 'Freedom Struggle', difficulty: 'hard', prompt: 'In which year did the Dandi Salt March begin?', options: ['1919', '1930', '1942', '1922'], answer: 1 },
  { topic: 'Freedom Struggle', difficulty: 'easy', prompt: 'Who gave the slogan "Jai Hind" its popularity through the INA?', options: ['Bhagat Singh', 'Subhas Chandra Bose', 'Jawaharlal Nehru', 'Sardar Patel'], answer: 1 },
  { topic: 'General', difficulty: 'easy', prompt: 'Which Indian city is known as the Pink City?', options: ['Jodhpur', 'Udaipur', 'Jaipur', 'Bikaner'], answer: 2 },
  { topic: 'General', difficulty: 'medium', prompt: 'Which raga is traditionally associated with the monsoon?', options: ['Malhar', 'Yaman', 'Bhairavi', 'Darbari'], answer: 0 },
  { topic: 'General', difficulty: 'hard', prompt: 'Which Indian state has the longest coastline?', options: ['Andhra Pradesh', 'Tamil Nadu', 'Maharashtra', 'Gujarat'], answer: 3 },
];
