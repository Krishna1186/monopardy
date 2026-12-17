import type { TopicRows } from './bank';

/** Chance cards draw from these mixed categories. */
export const CHANCE_TOPICS: Record<string, TopicRows> = {
  'Science & Space': {
    easy: [
      ['Which planet is known as the Red Planet?', 'Mars', 'Venus', 'Jupiter', 'Mercury'],
      ['What is the chemical symbol for gold?', 'Au', 'Ag', 'Gd', 'Go'],
      ['Which gas do plants take in to make food?', 'Carbon dioxide', 'Oxygen', 'Nitrogen', 'Hydrogen'],
    ],
    medium: [
      ['Which Indian physicist discovered the Raman effect?', 'C. V. Raman', 'Homi Bhabha', 'J. C. Bose', 'S. N. Bose'],
      ['Who is called the Missile Man of India?', 'A. P. J. Abdul Kalam', 'Vikram Sarabhai', 'Satish Dhawan', 'Homi Bhabha'],
      ['The boson is named after which Indian physicist?', 'Satyendra Nath Bose', 'C. V. Raman', 'Meghnad Saha', 'J. C. Bose'],
    ],
    hard: [
      ['ISRO\'s launch centre at Sriharikota is named after whom?', 'Satish Dhawan', 'Vikram Sarabhai', 'A. P. J. Abdul Kalam', 'Homi Bhabha'],
      ['The Chandrasekhar limit is the maximum mass of what?', 'A white dwarf star', 'A black hole', 'A comet', 'A gas giant'],
      ['In which year was India\'s first satellite, Aryabhata, launched?', '1975', '1969', '1980', '1984'],
    ],
  },
  'Business & Brands': {
    easy: [
      ['Which company made the Nano car?', 'Tata Motors', 'Maruti Suzuki', 'Mahindra', 'Bajaj Auto'],
      ['Amul is headquartered in which state?', 'Gujarat', 'Punjab', 'Maharashtra', 'Karnataka'],
      ['Parle-G is a famous brand of what?', 'Biscuits', 'Soap', 'Tea', 'Toothpaste'],
    ],
    medium: [
      ['Who co-founded Infosys and was its first CEO?', 'N. R. Narayana Murthy', 'Azim Premji', 'Shiv Nadar', 'Nandan Nilekani'],
      ['Walmart bought a majority stake in which Indian company in 2018?', 'Flipkart', 'Snapdeal', 'Myntra', 'Paytm'],
      ['Which is India\'s largest public sector bank?', 'State Bank of India', 'Punjab National Bank', 'Bank of Baroda', 'Canara Bank'],
    ],
    hard: [
      ['Who founded the Tata Group?', 'Jamsetji Tata', 'J. R. D. Tata', 'Ratan Tata', 'Dorabji Tata'],
      ['SEBI regulates which part of the economy?', 'Securities markets', 'Banks', 'Insurance', 'Telecom'],
      ['Which organisation built and runs UPI?', 'NPCI', 'RBI', 'SBI', 'NITI Aayog'],
    ],
  },
  Literature: {
    easy: [
      ['Who wrote Gitanjali and won the Nobel Prize for Literature?', 'Rabindranath Tagore', 'Premchand', 'Kalidasa', 'Sarojini Naidu'],
      ['Who wrote the Harry Potter books?', 'J. K. Rowling', 'Roald Dahl', 'Enid Blyton', 'C. S. Lewis'],
      ['Who wrote The Jungle Book?', 'Rudyard Kipling', 'Ruskin Bond', 'R. K. Narayan', 'Mark Twain'],
    ],
    medium: [
      ['Who wrote The God of Small Things?', 'Arundhati Roy', 'Kiran Desai', 'Jhumpa Lahiri', 'Anita Desai'],
      ['Who wrote the Hindi novel Godaan?', 'Premchand', 'Harivansh Rai Bachchan', 'Jaishankar Prasad', 'Mahadevi Varma'],
      ['Who wrote Midnight\'s Children?', 'Salman Rushdie', 'Vikram Seth', 'Amitav Ghosh', 'V. S. Naipaul'],
    ],
    hard: [
      ['Who wrote the Sanskrit play Abhijnanasakuntalam?', 'Kalidasa', 'Bhasa', 'Banabhatta', 'Bhavabhuti'],
      ['Who won the 2022 International Booker Prize for Tomb of Sand?', 'Geetanjali Shree', 'Arundhati Roy', 'Perumal Murugan', 'Banu Mushtaq'],
      ['What was Ruskin Bond\'s first novel?', 'The Room on the Roof', 'The Blue Umbrella', 'Rusty Runs Away', 'Vagrants in the Valley'],
    ],
  },
  'Technology & Internet': {
    easy: [
      ['Who co-founded Microsoft with Paul Allen?', 'Bill Gates', 'Steve Jobs', 'Mark Zuckerberg', 'Larry Page'],
      ['Sundar Pichai is the CEO of which company?', 'Google', 'Microsoft', 'Apple', 'Amazon'],
      ['What does WWW stand for?', 'World Wide Web', 'World Web Window', 'Wide Web World', 'Web Wide World'],
    ],
    medium: [
      ['Which Indian-born engineer co-founded Hotmail?', 'Sabeer Bhatia', 'Vinod Khosla', 'Nandan Nilekani', 'Sam Pitroda'],
      ['How many digits does an Aadhaar number have?', '12', '10', '16', '14'],
      ['What does PDF stand for?', 'Portable Document Format', 'Printable Data File', 'Public Document Form', 'Page Description File'],
    ],
    hard: [
      ['Who invented the World Wide Web?', 'Tim Berners-Lee', 'Vint Cerf', 'Alan Turing', 'Linus Torvalds'],
      ['Which Indian-American engineer co-invented USB?', 'Ajay Bhatt', 'Vinod Dham', 'Narinder Singh Kapany', 'Sam Pitroda'],
      ['What was India\'s first indigenous supercomputer, unveiled in 1991?', 'PARAM 8000', 'Anupam', 'Flosolver', 'Aaditya'],
    ],
  },
  'Art & Culture': {
    easy: [
      ['Bharatanatyam is a classical dance from which state?', 'Tamil Nadu', 'Kerala', 'Odisha', 'Manipur'],
      ['Diwali is known as the festival of what?', 'Lights', 'Colours', 'Kites', 'Boats'],
      ['Kathakali is a dance-drama from which state?', 'Kerala', 'Karnataka', 'Assam', 'Punjab'],
    ],
    medium: [
      ['Madhubani painting comes from which state?', 'Bihar', 'Rajasthan', 'Odisha', 'Gujarat'],
      ['Bihu is the main festival of which state?', 'Assam', 'Punjab', 'Kerala', 'Bihar'],
      ['Which 19th-century artist painted gods and heroines in European oil style?', 'Raja Ravi Varma', 'M. F. Husain', 'Amrita Sher-Gil', 'Nandalal Bose'],
    ],
    hard: [
      ['Pattachitra scroll painting is a tradition of which state?', 'Odisha', 'Gujarat', 'Punjab', 'Himachal Pradesh'],
      ['Who designed the flag that became the basis of India\'s national flag?', 'Pingali Venkayya', 'Nandalal Bose', 'Bhikaiji Cama', 'Abanindranath Tagore'],
      ['Sattriya is a classical dance from which state?', 'Assam', 'Manipur', 'Tripura', 'Sikkim'],
    ],
  },
};
