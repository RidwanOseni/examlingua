# agents/morph_analyzer.py
import sys
import json
import pymorphy3

def analyze_sentence(sentence: str) -> list:
    """Analyze Russian sentence morphology using pymorphy3."""
    morph = pymorphy3.MorphAnalyzer()
    words = sentence.split()
    results = []
    
    for word in words:
        parsed = morph.parse(word)[0]  # Get most likely parse [4]
        tag = parsed.tag
        
        results.append({
            "word": word,
            "normal_form": parsed.normal_form,
            "tag": str(tag),
            "pos": tag.POS if hasattr(tag, 'POS') else None,
            "gender": tag.gender if hasattr(tag, 'gender') else None,
            "number": tag.number if hasattr(tag, 'number') else None,
            "case": tag.case if hasattr(tag, 'case') else None,
            "animacy": tag.animacy if hasattr(tag, 'animacy') else None,
            "aspect": tag.aspect if hasattr(tag, 'aspect') else None,
            "tense": tag.tense if hasattr(tag, 'tense') else None,
            "person": tag.person if hasattr(tag, 'person') else None,
        })
    
    return results

if __name__ == "__main__":
    if len(sys.argv) > 1:
        input_sentence = sys.argv[1]  # FIXED: Was [5], should be [1]
        try:
            analysis = analyze_sentence(input_sentence)
            print(json.dumps({"analysis": analysis, "status": "success"}))
        except Exception as e:
            print(json.dumps({"error": str(e), "status": "error"}))