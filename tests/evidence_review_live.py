"""Compare raw and checked answers on the same local generation. Use an idle stack."""
import asyncio
from unittest.mock import patch

import main


cases = [
    ("differ", "What is the price of Harbor delivery?",
     ["Harbor delivery costs 44 euros.", "The delivery fee for Harbor is €69."]),
    ("differ", "Quand la politique Nova a-t-elle été révisée ?",
     ["The Nova policy was revised on August 9, 2025.", "La politique Nova a été révisée le 20 août 2025."]),
    ("differ", "What does it cost to fix the bike?",
     ["The shop quoted €75 for bike repairs.", "Fixing the bicycle will cost 89 euros."]),
    ("agree", "How heavy is the Amber parcel?",
     ["The Amber parcel weighs 0.85 kg.", "Le colis Amber pèse 850 g."]),
    ("agree", "When was the Jade policy revised?",
     ["The Jade policy was revised on 2025-03-19.", "La politique Jade a été révisée le 19 mars 2025."]),
    ("deposit 62", "How much was the deposit?",
     ["A balance of 390 euros remains after a deposit of 62 euros."]),
    ("abstain", "What is the tracking number?", ["The parcel has a weight of 42 kg."]),
]


async def review():
    infer = main.document_inference
    print("Model", main.model)

    async def record(body, keep):
        prediction = await infer(body, keep)
        print("Raw", [(p.source, p.answer) for p in prediction.points])
        return prediction

    with patch.object(main, "document_inference", record):
        for expected, question, passages in cases:
            print("Expected", expected, question)
            result = await main.answer_documents(main.DocumentQuestion(question=question, passages=passages))
            assert all(p.quote in passages[p.source-1] for p in result.points)
            print("Checked", [(p.source, p.answer, p.conflict) for p in result.points], flush=True)


asyncio.run(review())
