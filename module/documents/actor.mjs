/**
 * Acteur 13 Omens. Le Dice Bag ("bourse") est un Acteur unique créé
 * automatiquement par le système : il est retiré de la liste des types
 * proposés dans la fenêtre de création.
 */
export class Omens13Actor extends Actor {
  static async createDialog(data = {}, createOptions = {}, options = {}, renderOptions = {}) {
    const types = (options.types ?? this.TYPES).filter(type => type !== "bourse");
    return super.createDialog(data, createOptions, { ...options, types }, renderOptions);
  }

  /**
   * Tokens liés à leur Acteur par défaut ("Link Actor Data") : sans ça, la fiche
   * ouverte depuis un token serait une copie, dont les Blessures ne suivraient ni
   * l'Acteur ni le Dice Bag. Un choix déjà présent dans les données (import,
   * duplication) est respecté.
   */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    if (!foundry.utils.hasProperty(data, "prototypeToken.actorLink")) {
      this.prototypeToken.updateSource({ actorLink: true });
    }
  }
}
