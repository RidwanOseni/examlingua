export const A1_RUSSIAN_GOLDEN_EXAMPLES = [
    // CASE_MISMATCH examples (2 from your file)
    {
      id: "case_1",
      input: "Я вижу красивая девушка",
      expected_output: "Я вижу красивую девушку",
      explanation: "Accusative case required after transitive verb 'видеть' (object of seeing)",
      error_type: "CASE_MISMATCH",
      severity: "HIGH"
    },
    {
      id: "case_2", 
      input: "Я говорю о мама",
      expected_output: "Я говорю о маме",
      explanation: "Prepositional case required after preposition 'о' (about)",
      error_type: "CASE_MISMATCH",
      severity: "HIGH"
    },
    
    // GENDER_MISMATCH examples (2 from your file)
    {
      id: "gender_1",
      input: "большой книга",
      expected_output: "большая книга",
      explanation: "Feminine noun 'книга' requires feminine adjective ending '-ая'",
      error_type: "GENDER_MISMATCH", 
      severity: "LOW"
    },
    {
      id: "gender_2",
      input: "стол красная",
      expected_output: "стол красный",
      explanation: "Masculine noun 'стол' requires masculine adjective ending '-ый'",
      error_type: "GENDER_MISMATCH",
      severity: "LOW"
    },
    
    // NUMBER_MISMATCH examples (2 from your file)  
    {
      id: "number_1",
      input: "эти книга",
      expected_output: "эти книги",
      explanation: "Demonstrative pronoun 'эти' (these) requires plural noun form",
      error_type: "NUMBER_MISMATCH",
      severity: "LOW"
    },
    {
      id: "number_2",
      input: "столы высокий",
      expected_output: "столы высокие",
      explanation: "Plural noun 'столы' requires plural adjective ending '-ие'",
      error_type: "NUMBER_MISMATCH",
      severity: "LOW"
    },
    
    // VERB_CONJUGATION examples (2 from your file)
    {
      id: "verb_1",
      input: "Я делать",
      expected_output: "Я делаю",
      explanation: "First person singular present tense requires '-ю' ending for делать",
      error_type: "VERB_CONJUGATION",
      severity: "HIGH"
    },
    {
      id: "verb_2",
      input: "Он ходить",
      expected_output: "Он ходит",
      explanation: "Third person singular present tense requires '-ит' ending for ходить",
      error_type: "VERB_CONJUGATION",
      severity: "HIGH"
    },
    
    // ASPECT_MISUSE examples (FIXED: Replaced invalid example)
    {
      id: "aspect_1",
      input: "Я читал книгу вчера",
      expected_output: "Я прочитал книгу вчера",
      explanation: "Completed action in past requires perfective aspect 'прочитать' (not imperfective 'читать')",
      error_type: "ASPECT_MISUSE",
      severity: "HIGH"
    },
    {
      id: "aspect_2",
      input: "Я написал письмо сейчас",
      expected_output: "Я пишу письмо сейчас",
      explanation: "Ongoing present action requires imperfective aspect 'писать' (not perfective 'написать')",
      error_type: "ASPECT_MISUSE",
      severity: "HIGH"
    },
    
    // PREPOSITION_MISUSE example (1 from your file)
    {
      id: "prep_1",
      input: "Я иду в магазине",
      expected_output: "Я иду в магазин",
      explanation: "Direction/movement requires accusative case (в + accusative), not prepositional case",
      error_type: "PREPOSITION_MISUSE",
      severity: "HIGH"
    },
    
    // WRONG_CASE_AFTER_PREP examples (2 from your file)
    {
      id: "case_prep_1",
      input: "без деньги",
      expected_output: "без денег",
      explanation: "Genitive case required after preposition 'без' (without)",
      error_type: "WRONG_CASE_AFTER_PREP",
      severity: "HIGH"
    },
    {
      id: "case_prep_2",
      input: "к брат",
      expected_output: "к брату",
      explanation: "Dative case required after preposition 'к' (to/towards)",
      error_type: "WRONG_CASE_AFTER_PREP",
      severity: "HIGH"
    },
    
    // WORD_ORDER example (1 from your file)
    {
      id: "wordorder_1",
      input: "Книгу интересную я читаю",
      expected_output: "Я читаю интересную книгу",
      explanation: "Standard SVO (Subject-Verb-Object) word order is clearer for A1 communication",
      error_type: "WORD_ORDER",
      severity: "LOW"
    },
    
    // SPELLING: SOFT_SIGN_MISSING examples (Simplified A1 examples)
    {
      id: "spelling_1",
      input: "он хочет учит",
      expected_output: "он хочет учить",
      explanation: "Infinitive verb form requires soft sign (ь) at the end after 'хотеть'",
      error_type: "SOFT_SIGN_MISSING",
      severity: "LOW"
    },
    {
      id: "spelling_2", 
      input: "я могу говори",
      expected_output: "я могу говорить",
      explanation: "Infinitive verb form requires soft sign (ь) at the end after 'мочь'",
      error_type: "SOFT_SIGN_MISSING",
      severity: "LOW"
    }
  ];