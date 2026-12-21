// Where each rule comes from. Every page here was read on the "checked" date, and "says" is our own summary of it.
const ATS = "ATS company", UNI = "University career center", GOV = "Government careers service";
const checked = "21 December 2026";

export const SOURCES = {
  greenhouse: { org: "Greenhouse", kind: ATS, title: "Unsuccessful resume parse", url: "https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse",
    says: "Lists what makes its reader fail: columns, tables, headers, footers, graphics, scans, spaced-out letters, unclear sections, shortened job titles and files over 2.5 MB." },
  workday: { org: "Workday", kind: ATS, title: "Set up prospects and candidates", url: "https://doc.workday.com/admin-guide/en-us/human-capital-management/recruiting/candidates/set-up-prospects-and-candidates/hdc1552497830785.html",
    says: "Reading works best on CVs with no images or image-based styles." },
  scu: { org: "Santa Clara University", kind: UNI, title: "Common ATS resume formatting mistakes", url: "https://scu.edu/careercenter/toolkit/job-scan-common-ats-resume-formatting-mistakes",
    says: "One date style, common section names, simple bullets, standard fonts at 10 to 12 points, and contact details in the main text." },
  buffalo: { org: "University at Buffalo", kind: UNI, title: "ATS-friendly resumes", url: "https://management.buffalo.edu/career-resource-center/students/preparation/tools/correspondence/resume/electronic.html",
    says: "No images, tables, headers, footers or page numbers. Full web addresses for links, full job titles, four-digit years, and results with numbers." },
  mcphs: { org: "MCPHS University", kind: UNI, title: "Navigating applicant tracking systems", url: "https://www.mcphs.edu/academics/career-development-center/job-internship-search/interviewing/navigating-applicant-tracking-systems",
    says: "Avoid text boxes, icons, tables and columns. Put your name in the file name. Paste your CV into a plain-text file to check it." },
  utah: { org: "University of Utah", kind: UNI, title: "How to create an ATS-friendly resume", url: "https://careers.utah.edu/uncategorized/how-to-create-an-ats-friendly-resume-for-university-students/",
    says: "Use standard section names, not creative ones. Newest first, bullet points instead of paragraphs, and a text-based PDF." },
  bu: { org: "Boston University", kind: UNI, title: "Better bullet points for resumes", url: "https://www.bu.edu/eng/files/2022/07/Better-Bullet-Points-for-Resumes.pdf",
    says: "Start with a specific action verb, avoid \"Responsible for\", \"worked\", \"helped\" and \"assisted\", and add numbers where you can." },
  harvard: { org: "Harvard University", kind: UNI, title: "Create a strong resume", url: "https://careerservices.fas.harvard.edu/resources/create-a-strong-resume",
    says: "Avoid personal pronouns, slang, a picture and a list of references. Newest first. Show results with facts and numbers." },
  csusm: { org: "California State University San Marcos", kind: UNI, title: "Resume tips", url: "https://www.csusm.edu/careers/careerservices/roadmap/resumetips.pdf",
    says: "Avoid \"Responsible for\" and \"my\", and don't repeat the same verb many times." },
  davis: { org: "UC Davis", kind: UNI, title: "What is a resume?", url: "https://careercenter.ucdavis.edu/node/126",
    says: "Newest first. Leave out references and the line \"References available upon request\"." },
  irvine: { org: "UC Irvine", kind: UNI, title: "Resume help", url: "https://career.uci.edu/wp-content/uploads/2020/09/QT_ResumeHelpALUMNI.pdf",
    says: "Use a simple, professional email address based on your name." },
  kent: { org: "University of Kent", kind: UNI, title: "Writing a CV", url: "https://student.kent.ac.uk/careers/making-applications/cv",
    says: "At most two sides of A4, and academic CVs can be longer. A UK CV has no photo or date of birth, but some other countries expect them." },
  ncs: { org: "National Careers Service (UK)", kind: GOV, title: "How to write a CV", url: "https://nationalcareers.service.gov.uk/careers-advice/cv-sections",
    says: "Include name, phone, email and a profile link. Leave out age, date of birth, marital status and nationality. Gaps are normal. Saying that references are available on request is fine, but leave out their contact details." },
  openu: { org: "The Open University", kind: UNI, title: "How to write a CV", url: "https://www.open.edu/openlearn/education-development/employability-hub/how-write-cv",
    says: "A gap of a few months is usually no concern. Don't stretch other jobs to cover a gap, because employers check." },
};
for (const s of Object.values(SOURCES)) s.checked = checked;
