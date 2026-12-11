// Gegen Quellen geprüfte Einträge des Grundwissens.
// Alles, was hier NICHT steht, gilt als „nicht durch Quelle bestätigt“.
// Format: Schlüssel -> 'Quelle (Prüfdatum)'
export const VERIFIED = {
  // Wechselwirkungen: Schlüssel 'gruppeA|gruppeB' bzw. 'WirkstoffA+WirkstoffB|…'
  inter: {
    "nsar|antikoagulans": "Fachinformation Apixaban (Eliquis) + Pharmazeutische Zeitung (geprüft 12/2026)",
    "nsar|thrombozytenhemmer": "Fachinformation Clopidogrel + NHS (Clopidogrel) (geprüft 12/2026)",
    "antikoagulans|thrombozytenhemmer": "Fachinformation Apixaban (Eliquis) + Fachinformation Clopidogrel + Pharmazeutische Zeitung (geprüft 12/2026)",
    "nsar|ace": "Fachinformation Ramipril + Pharmazeutische Zeitung (geprüft 12/2026)",
    "nsar|sartan": "Fachinformation Candesartan + Pharmazeutische Zeitung (geprüft 12/2026)",
    "nsar|diuretikum": "Fachinformation Furosemid + Pharmazeutische Zeitung (geprüft 12/2026)",
    "ace|kaliumsparend": "Fachinformation Ramipril + NHS (Ramipril) (geprüft 12/2026)",
    "sartan|kaliumsparend": "Fachinformation Candesartan + NHS (Candesartan) (geprüft 12/2026)",
    "ssri|nsar": "Fachinformation Sertralin + Fachinformation Citalopram (geprüft 12/2026)",
    "ssri|antikoagulans": "Fachinformation Apixaban (Eliquis) + Fachinformation Citalopram + Pharmazeutische Zeitung (geprüft 12/2026)",
    "Sertralin+Citalopram+Escitalopram+Venlafaxin+Amitriptylin+Duloxetin+Fluoxetin+Paroxetin+Trazodon+Doxepin+Johanniskraut|Tramadol+Fentanyl": "Fachinformation Citalopram + Fachinformation Tramadol + Medsafe (NZ-Arzneimittelbehörde) (geprüft 12/2026)",
    "opioid|benzodiazepin": "Fachinformation Tramadol + US-Arzneimittelbehörde FDA (2016) (geprüft 12/2026)",
    "Simvastatin|Clarithromycin": "Fachinformation Simvastatin + NHS (Simvastatin) (geprüft 12/2026)",
    "Omeprazol+Esomeprazol|Clopidogrel": "Fachinformation Clopidogrel + NHS (Clopidogrel) (geprüft 12/2026)",
    "nitrat|pde5": "Fachinformation Sildenafil (Viagra) + Pharmazeutische Zeitung (geprüft 12/2026)",
    "Citalopram+Escitalopram|qt": "Fachinformation Citalopram + Pharmazeutische Zeitung (geprüft 12/2026)",
    "serotonerg|triptan": "Fachinformation Citalopram + Fachinformation Sertralin (geprüft 12/2026)",
    "serotonerg|serotonerg": "Fachinformation Citalopram + Fachinformation Sertralin + Medsafe (geprüft 12/2026)",
    "enzyminduktor|Apixaban+Rivaroxaban+Edoxaban+Phenprocoumon+Dabigatran": "Fachinformation Apixaban (Eliquis) + Pharmazeutische Zeitung (geprüft 12/2026)",
    "kaliumzufuhr|ace": "Fachinformation Ramipril + NHS (Ramipril) (geprüft 12/2026)",
    "kaliumzufuhr|sartan": "Fachinformation Candesartan + NHS (Candesartan) (geprüft 12/2026)",
    "ace|sartan": "Fachinformation Ramipril + Fachinformation Candesartan (geprüft 12/2026)",
    "psych|nsar": "Fachinformation Lithium + NHS (Lithium) (geprüft 12/2026)",
    "psych|diuretikum": "Fachinformation Lithium + Fachinformation Furosemid + NHS (Lithium) (geprüft 12/2026)",
    "psych|ace": "Fachinformation Lithium + Fachinformation Ramipril + NHS (Lithium) (geprüft 12/2026)",
    "opioid|alkohol": "Fachinformation Tramadol + US-Arzneimittelbehörde FDA (2016) (geprüft 12/2026)",
    "Simvastatin|grapefruit": "Fachinformation Simvastatin + NHS (Simvastatin) (geprüft 12/2026)",
  },
  med: {},   // Medikamentenname (n)
  lab: {},   // Laborwert-Schlüssel (k)
  term: {},  // Fachbegriff (t)
  abbr: {},  // Abkürzung (t)
};
