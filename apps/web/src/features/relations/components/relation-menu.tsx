import { BuildingIcon, EllipsisIcon, LinkIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { Party, Relation } from '../types'

export type EntryRole = 'supplier' | 'customer' | 'competitor' | 'tier2'

/** `other` names the end of the relation that is not `party` (the page's stock, or the supplier a tier-2 entry reaches). */
export type MenuEntry = { party: Party; relation: Relation; role: EntryRole; other: string }

export type RelationMenuActions = {
  onEdit: (entry: MenuEntry) => void
  onDelete: (entry: MenuEntry) => void
  onEditCompany: (company: Extract<Party, { type: 'company' }>) => void
  onLink: (company: Extract<Party, { type: 'company' }>) => void
  onAddSupplierOf: (party: Party) => void
}

/** The `⋯` menu of an entry: the relation, then the company, then (for a supplier) Add supplier of it. */
export function RelationMenu({ entry, actions }: { entry: MenuEntry; actions: RelationMenuActions }) {
  const { t } = useTranslation('relations')
  // A dialog opens from an item: Radix would give focus back to the trigger after the dialog opened, and the dialog's
  // focus trap would then pull it away again (chains F-VC-5). Closing with Esc still returns focus to the trigger.
  const chose = useRef(false)
  const choose = (run: () => void) => () => {
    chose.current = true
    run()
  }
  const { party, role } = entry
  const company = party.type === 'company' ? party : null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('entry.menu', { name: party.name, role: t(`role.${role}`) })}
          data-relation-menu={entry.relation.id}
        >
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (chose.current) event.preventDefault()
          chose.current = false
        }}
      >
        <DropdownMenuItem onSelect={choose(() => actions.onEdit(entry))}>
          <PencilIcon aria-hidden="true" />
          {t(role === 'tier2' ? 'menu.editLink' : 'menu.edit')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={choose(() => actions.onDelete(entry))}>
          <Trash2Icon className="text-destructive" aria-hidden="true" />
          {t(role === 'tier2' ? 'menu.deleteLink' : 'menu.delete')}
        </DropdownMenuItem>
        {company ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={choose(() => actions.onEditCompany(company))}>
              <BuildingIcon aria-hidden="true" />
              {t('menu.editCompany')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={choose(() => actions.onLink(company))}>
              <LinkIcon aria-hidden="true" />
              {t('menu.link')}
            </DropdownMenuItem>
          </>
        ) : null}
        {role === 'supplier' ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={choose(() => actions.onAddSupplierOf(party))}>
              <PlusIcon aria-hidden="true" />
              {t('menu.addSupplierOf', { name: party.name })}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
