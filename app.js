const demoProfiles = [
  {name:"Camille",age:29,emoji:"🌿",bio:"Aime les balades, les voyages et les bons cafés."},
  {name:"Thomas",age:34,emoji:"🎸",bio:"Musique, cuisine maison et découvertes."},
  {name:"Sarah",age:31,emoji:"🌸",bio:"Curieuse, souriante et passionnée de cinéma."}
];
const likes = JSON.parse(localStorage.getItem("ea_likes") || "[]");
const list = document.getElementById("profile-list");
const likesList = document.getElementById("likes-list");
function render(){
  list.innerHTML = "";
  demoProfiles.forEach((p) => {
    const card = document.createElement("article");
    card.className = "profile-card";
    const avatar = document.createElement("div"); avatar.className = "avatar"; avatar.textContent = p.emoji;
    const title = document.createElement("h3"); title.textContent = `${p.name}, ${p.age} ans`;
    const bio = document.createElement("p"); bio.textContent = p.bio;
    const button = document.createElement("button"); button.textContent = likes.includes(p.name) ? "Intérêt envoyé ✓" : "Envoyer un intérêt";
    button.disabled = likes.includes(p.name);
    button.addEventListener("click", () => { likes.push(p.name); localStorage.setItem("ea_likes", JSON.stringify(likes)); render(); });
    card.append(avatar,title,bio,button); list.append(card);
  });
  document.getElementById("like-count").textContent = `${likes.length} intérêt(s)`;
  likesList.innerHTML = "";
  if(!likes.length){ const li=document.createElement("li"); li.className="muted"; li.textContent="Vous n'avez encore manifesté aucun intérêt."; likesList.append(li); }
  else likes.forEach(n => { const li=document.createElement("li"); li.textContent=n; likesList.append(li); });
}
document.getElementById("profile-form").addEventListener("submit", e => {
  e.preventDefault();
  const name=document.getElementById("name").value.trim();
  const age=Number(document.getElementById("age").value);
  if(age<18){document.getElementById("profile-status").textContent="Cette démonstration est réservée aux personnes majeures (18 ans et plus).";return;}
  localStorage.setItem("ea_profile", JSON.stringify({name,age,bio:document.getElementById("bio").value.trim()}));
  document.getElementById("profile-status").textContent="Profil enregistré sur cet appareil.";
});
render();
