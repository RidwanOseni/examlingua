# agents/morph_analyzer.py
import sys
import json
import pymorphy3
import re
import uuid  # ADDED for deterministic UUIDs
from opik import Opik

def analyze_sentence(sentence: str, trace_id: str = None) -> list:
    """Analyze Russian sentence morphology using pymorphy3 with improved parsing."""
    # Initialize Opik with the passed trace_id to maintain thread continuity
    client = Opik()
    
    # FIX: Create span with parent trace_id from Node.js to bridge the "Blind Spot"
    # Using TypeScript-like syntax for consistency
    span = client.span(
        name="morphological_parsing_py",
        input={"sentence": sentence},
        type="tool",  # Valid SpanType as specified
        trace_id=trace_id
    )
    
    morph = pymorphy3.MorphAnalyzer()
    # Strip punctuation to prevent pymorphy3 parse failure [11]
    clean_text = re.sub(r'[^\w\s]', '', sentence)
    words = clean_text.split()
    results = []
    
    for word in words:
        # Capture top 3 parses to handle homonymy (The Russian Trap) [12]
        parses = morph.parse(word)[:3]
        word_alternatives = []
        for p in parses:
            tag = p.tag
            word_alternatives.append({
                "normal_form": p.normal_form,
                "pos": tag.POS if hasattr(tag, 'POS') else None,
                "gender": tag.gender if hasattr(tag, 'gender') else None,
                "number": tag.number if hasattr(tag, 'number') else None,
                "case": tag.case if hasattr(tag, 'case') else None,
                "animacy": tag.animacy if hasattr(tag, 'animacy') else None,
                "aspect": tag.aspect if hasattr(tag, 'aspect') else None,  # For Aspectual Blind Spot [13]
                "tense": tag.tense if hasattr(tag, 'tense') else None,
                "person": tag.person if hasattr(tag, 'person') else None,
                "score": round(p.score, 3)
            })
        
        results.append({
            "word": word,
            "parses": word_alternatives
        })
    
    # Log output to Opik before ending span using TypeScript-like syntax
    span.update(output={"analysis_count": len(results), "status": "success"})
    span.end()
    
    # FIX: Explicitly flush to ensure background threads transmit data before CLI exit
    client.flush()
    return results

if __name__ == "__main__":
    # FIX: Corrected argument indices - sentence at index 1, trace_id at index 2
    input_sentence = sys.argv[1] if len(sys.argv) > 1 else ""
    parent_trace_id = sys.argv[2] if len(sys.argv) > 2 else None
    
    try:
        analysis = analyze_sentence(input_sentence, parent_trace_id)
        print(json.dumps({"analysis": analysis, "status": "success"}))
    except Exception as e:
        print(json.dumps({"error": str(e), "status": "error"}))