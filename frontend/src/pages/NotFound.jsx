import { ArrowRight, Compass } from 'lucide-react'
import { Link } from 'react-router'
import Page from '../components/Page.jsx'

export default function NotFound() {
  return (
    <Page className="history">
      <div className="history-empty card">
        <div className="empty-icon">
          <Compass size={26} />
        </div>
        <h1>Page not found</h1>
        <p>That page doesn&apos;t exist. Head back to the workspace.</p>
        <Link to="/workspace" className="btn btn-primary">
          Open the workspace <ArrowRight size={17} />
        </Link>
      </div>
    </Page>
  )
}
