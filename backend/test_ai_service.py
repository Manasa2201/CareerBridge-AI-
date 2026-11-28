from ai_service import analyze_resume

sample_resume = """
Name: Manasa Mannem

Technical Skills:
Python, SQL, JavaScript, React, Flask, Machine Learning

Projects:
CareerBridge AI - Smart Placement and Internship Portal
Resume analyzer with AI skill-gap analysis.

Certifications:
Python Certification - CodeTantra

Education:
B.Tech Computer Science, QIS College of Engineering and Technology

GitHub: https://github.com/Manasa2201
LinkedIn: https://linkedin.com/in/example
"""

result = analyze_resume(sample_resume)

print("\n========== AI ANALYSIS ==========\n")

print(result)